"""Deleting an account (OS-812): everything of that person goes, and nothing of anyone else's."""

from __future__ import annotations

import io
import json
import zipfile
from collections.abc import Iterator
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
import respx
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select, update

from tests.test_activities import Ctx, ctx  # noqa: F401
from tests.test_admin_role import FULL, ids, second  # noqa: F401
from zankup import accounts, admin
from zankup.accounts import delete_account
from zankup.api import account
from zankup.api.transfers import upload_path
from zankup.auth import rate_limit
from zankup.auth.security import hash_password
from zankup.backup import LocalObjectStore, run_backup
from zankup.core.config import Settings, get_settings
from zankup.db.models import (
    Base,
    DailyHealth,
    DeletedUser,
    Device,
    Gear,
    ImportRow,
    Invitation,
    Job,
    SleepSession,
    User,
    UserKey,
    UserSettings,
    WeightEntry,
)
from zankup.health import google
from zankup.jobs.queue import enqueue
from zankup.jobs.scheduler import Scheduler
from zankup.jobs.worker import Worker

EMAIL = "someone@example.com"
PASSWORD = "a long and unique passphrase"


@pytest.fixture
def settings(second: TestClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[Settings]:  # noqa: F811
    """An instance with a data directory of its own."""
    current = FULL.model_copy(update={"data_dir": tmp_path / "data"})
    app: Any = second.app
    app.dependency_overrides[get_settings] = lambda: current
    monkeypatch.setattr(account, "limiter", rate_limit.LoginLimiter())
    yield current


def files_of(settings: Settings, user_id: int) -> list[Path]:
    paths = [settings.data_dir / name / str(user_id) / "a.bin" for name in ("raw", "photos", "exports")]
    for path in paths:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b"x")
        path.chmod(0o444)
    return paths


def delete_me(client: TestClient, **body: str) -> int:
    return client.post("/api/account/delete", json={"email": EMAIL, **body}).status_code


def test_every_table_of_a_person_goes_with_them() -> None:
    keeps = {
        (table.name, key.ondelete)
        for table in Base.metadata.tables.values()
        for key in table.foreign_keys
        if key.column.table.name == "users" and key.ondelete != "CASCADE"
    }
    assert keeps == {("invitations", "SET NULL")}  # removed by hand
    unlinked = {
        table.name
        for table in Base.metadata.tables.values()
        if "user_id" in table.columns and not table.columns["user_id"].foreign_keys
    }
    assert unlinked == {"deleted_users"}


@respx.mock
def test_deleting_removes_their_data_files_and_access(
    ctx: Ctx,  # noqa: F811
    second: TestClient,  # noqa: F811
    settings: Settings,
) -> None:
    revoked = respx.post(google.REVOKE_URL).respond(200)
    owner, other = ids(ctx.sessions)
    with ctx.sessions.begin() as db:
        google.connect(db, settings, other, {"refresh_token": "theirs", "access_token": "a"}, "h1")
        upload = ImportRow(user_id=other, filename="x.zip", size=1)
        db.add_all(
            [
                upload,
                UserSettings(user_id=other),
                Gear(user_id=other, kind="shoe", name="Shoes"),
                UserKey(user_id=other, name="garmin", secret=b"x", last4="1234"),
                Invitation(token_hash="h", note="Ana", user_id=other, expires_at=datetime.now(UTC)),
            ]
        )
        enqueue(db, "export", user_id=other)
    uploaded = upload_path(settings, upload.id)
    uploaded.parent.mkdir(parents=True)
    uploaded.write_bytes(b"x")
    theirs, mine = files_of(settings, other), files_of(settings, owner)

    assert second.post("/api/account/delete", json={"email": "other@example.com"}).status_code == 422
    assert second.get("/api/auth/me").status_code == 200
    assert delete_me(second, email=" Someone@Example.com ") == 204

    assert second.get("/api/auth/me").status_code == 401
    assert revoked.call_count == 1 and b"theirs" in revoked.calls[0].request.content
    assert not any(path.exists() for path in (*theirs, uploaded)) and all(path.exists() for path in mine)
    with ctx.sessions() as db:
        assert list(db.scalars(select(User.id))) == [owner]
        for table in Base.metadata.tables.values():
            if "user_id" in table.columns and table.name != "deleted_users":
                left = select(func.count()).select_from(table).where(table.c.user_id == other)
                assert db.scalar(left) == 0, table.name
        assert db.scalar(select(func.count()).select_from(Invitation)) == 0
        assert list(db.scalars(select(DeletedUser.user_id))) == [other]
    assert len(ctx.http.get("/api/activities").json()["items"]) == 3


def test_the_admins_account_stays(ctx: Ctx, settings: Settings) -> None:  # noqa: F811
    answer = ctx.http.post("/api/account/delete", json={"email": "runner@example.com"})
    assert answer.status_code == 403
    owner, _ = ids(ctx.sessions)
    with ctx.sessions() as db, pytest.raises(accounts.AdminAccountError):
        delete_account(db, settings, owner)
    assert ctx.http.get("/api/auth/me").status_code == 200


def test_it_asks_for_the_password_and_limits_attempts(
    ctx: Ctx,  # noqa: F811
    second: TestClient,  # noqa: F811
    settings: Settings,
) -> None:
    with ctx.sessions.begin() as db:
        db.execute(update(User).where(User.email == EMAIL).values(password_hash=hash_password(PASSWORD)))
    assert delete_me(second) == 400
    assert delete_me(second, password="wrong") == 400
    for _ in range(3):
        delete_me(second, password="wrong")
    assert delete_me(second, password=PASSWORD) == 429
    account.limiter.success(f"delete-account:{ids(ctx.sessions)[1]}")
    assert delete_me(second, password=PASSWORD) == 204


def test_without_a_password_the_session_must_be_recent(
    ctx: Ctx,  # noqa: F811
    second: TestClient,  # noqa: F811
    settings: Settings,
) -> None:
    _, other = ids(ctx.sessions)
    with ctx.sessions.begin() as db:
        old = datetime.now(UTC) - timedelta(minutes=16)
        db.execute(update(Device).where(Device.user_id == other).values(created_at=old))
    assert delete_me(second) == 403
    assert second.get("/api/auth/me").status_code == 200


def test_it_says_so_when_a_job_is_writing(
    ctx: Ctx,  # noqa: F811
    second: TestClient,  # noqa: F811
    settings: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(accounts, "LOCK_TIMEOUT_MS", 100)
    _, other = ids(ctx.sessions)
    with ctx.sessions() as job:
        job.add(WeightEntry(user_id=other, day=date.today(), weight_kg=60))
        job.flush()
        assert delete_me(second) == 409
    assert delete_me(second) == 204


def test_a_job_that_was_running_ends_quietly_and_leaves_nothing(
    ctx: Ctx,  # noqa: F811
    second: TestClient,  # noqa: F811
    settings: Settings,
) -> None:
    _, other = ids(ctx.sessions)
    with ctx.sessions.begin() as db:
        enqueue(db, "slow", user_id=other)
    left: list[Path] = []

    def slow(*_: object) -> None:
        assert delete_me(second) == 204
        left.extend(files_of(settings, other))  # it had no way to know

    assert Worker(ctx.sessions, {"slow": slow}).run_once() is True
    assert all(path.exists() for path in left)
    Scheduler(ctx.sessions, interval=None, owner_email="runner@example.com", settings=settings).tick()
    assert not any(path.exists() for path in left)
    with ctx.sessions() as db:
        assert db.scalar(select(func.count()).select_from(Job).where(Job.user_id == other)) == 0


def test_backups_drop_their_originals(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, settings: Settings
) -> None:
    monkeypatch.setattr("zankup.backup.dump_database", lambda settings, url, path: path.write_bytes(b"dump"))
    store = LocalObjectStore(tmp_path / "backups")
    for user_id in (1, 2, 21):
        files_of(settings, user_id)
    run_backup(settings, store)
    assert len(store.sizes("raw/")) == 3
    accounts.purge_files(settings, 2)
    run_backup(settings, store, deleted_users=[2])
    assert sorted(store.sizes("raw/")) == ["raw/1/a.bin", "raw/21/a.bin"]


def test_the_command_deletes_someone_who_cannot_sign_in(
    ctx: Ctx,  # noqa: F811
    settings: Settings,
    database: str,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    engine = create_engine(database)
    monkeypatch.setattr(admin, "get_engine", lambda: engine)
    monkeypatch.setattr(admin, "get_settings", lambda: settings)
    assert admin.main(["delete-user", "--email", "nobody@example.com"]) == 1
    monkeypatch.setattr("builtins.input", lambda _: "no")
    assert admin.main(["delete-user", "--email", EMAIL]) == 1
    monkeypatch.setattr("builtins.input", lambda _: EMAIL)
    assert admin.main(["delete-user", "--email", EMAIL]) == 0
    monkeypatch.setattr("builtins.input", lambda _: "runner@example.com")
    assert admin.main(["delete-user", "--email", "runner@example.com"]) == 1  # the admin's stays
    engine.dispose()
    with ctx.sessions() as db:
        assert list(db.scalars(select(User.email))) == ["runner@example.com"]


def test_the_export_has_health_weight_and_only_their_own(
    ctx: Ctx,  # noqa: F811
    tmp_path: Path,
) -> None:
    from zankup.exporter import write_export
    from zankup.photos import PhotoStore

    owner, other = ids(ctx.sessions)
    night = datetime(2026, 12, 1, 23, tzinfo=UTC)
    with ctx.sessions.begin() as db:
        for user_id, kilos in ((owner, 70), (other, 60)):
            db.add_all(
                [
                    WeightEntry(user_id=user_id, day=date(2026, 12, 1), weight_kg=kilos),
                    DailyHealth(
                        user_id=user_id, source="garmin", external_id="d", day=date(2026, 12, 1), steps=kilos
                    ),
                    SleepSession(
                        user_id=user_id,
                        source="garmin",
                        external_id="n",
                        day=date(2026, 12, 2),
                        start_utc=night,
                        end_utc=night + timedelta(hours=8),
                    ),
                ]
            )
    path = tmp_path / "out" / "export.zip"
    with ctx.sessions() as db:
        write_export(db, ctx.store, PhotoStore(tmp_path / "photos"), other, path)
    with zipfile.ZipFile(io.BytesIO(path.read_bytes())) as archive:
        read = {name: json.loads(archive.read(name)) for name in archive.namelist() if name.endswith(".json")}
    assert [w["weight_kg"] for w in read["weight.json"]] == [60]
    assert [d["steps"] for d in read["daily_health.json"]] == [60]
    assert len(read["sleep.json"]) == 1 and read["weekly_reports.json"] == []
    assert [a["id"] for a in read["activities.json"]] == [ctx.other_id]
    assert read["activities.json"][0]["summary"] is None
