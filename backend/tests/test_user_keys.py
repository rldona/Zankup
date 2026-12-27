"""Service keys per user (OS-803): each person syncs, uses the Coach and gets alerts with their own."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, func, select

from tests.test_activities import Ctx, ctx  # noqa: F401
from tests.test_admin_role import FULL, ids, second  # noqa: F401
from zankup import alerts, instance_keys
from zankup.db.models import InstanceKey, Job, Source, User, UserKey
from zankup.jobs import handlers
from zankup.jobs.queue import enqueue
from zankup.jobs.scheduler import Scheduler

GARMIN = "their-garmin-key-5678"
ANTHROPIC = "sk-ant-theirs-efgh"
RESEND = "re_theirs_ijkl"


@pytest.fixture(autouse=True)
def accept_keys(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(instance_keys, "check", lambda name, value: None)


def save_all(client: TestClient, **garmin: str) -> None:
    for name, value in (("garmin", GARMIN), ("anthropic", ANTHROPIC), ("resend", RESEND)):
        body = {"value": value, **(garmin if name == "garmin" else {})}
        assert client.put(f"/api/keys/{name}", json=body).status_code == 200


def test_a_new_user_starts_empty_and_saves_their_own_keys(ctx: Ctx, second: TestClient) -> None:  # noqa: F811
    before = ctx.http.get("/api/keys").json()
    empty = second.get("/api/keys").json()
    assert [(k["name"], k["configured"], k["source"], k["last4"]) for k in empty] == [
        ("garmin", False, None, None),
        ("anthropic", False, None, None),
        ("resend", False, None, None),
    ]
    save_all(second)
    answer = second.get("/api/keys")
    assert [(k["source"], k["last4"]) for k in answer.json()] == [
        ("app", "5678"),
        ("app", "efgh"),
        ("app", "ijkl"),
    ]
    assert GARMIN not in answer.text

    # The admin's are untouched, and each person's settings carry their own.
    assert ctx.http.get("/api/keys").json() == before
    admin, other = ids(ctx.sessions)
    with ctx.sessions() as db:
        assert db.scalar(select(func.count()).select_from(InstanceKey)) == 0
        assert all(GARMIN.encode() not in row.secret for row in db.scalars(select(UserKey)))
        mine = instance_keys.effective_for(FULL, db, admin)
        theirs = instance_keys.effective_for(FULL, db, other)
    assert mine == FULL
    assert theirs.garmin_personal_api_key is not None and theirs.anthropic_api_key is not None
    assert theirs.garmin_personal_api_key.get_secret_value() == GARMIN
    assert theirs.anthropic_api_key.get_secret_value() == ANTHROPIC
    assert theirs.backup_s3_secret_access_key is None

    # They can use what they gave a key for.
    assert second.get("/api/sources").json()[0]["configured"] is True
    assert second.post("/api/sync").status_code == 202
    assert second.get("/api/ai/status").json()["available"] is True

    # And without it, it is off again, for them only.
    for name in ("garmin", "anthropic", "resend"):
        assert second.delete(f"/api/keys/{name}").json()["configured"] is False
    assert second.post("/api/sync").status_code == 409
    assert second.get("/api/ai/status").json()["available"] is False
    assert ctx.http.get("/api/ai/status").json()["available"] is True


def test_a_key_moved_to_another_person_does_not_work(ctx: Ctx, second: TestClient) -> None:  # noqa: F811
    save_all(second)
    with ctx.sessions.begin() as db:
        third = User(email="third@example.com")
        db.add(third)
        db.flush()
        row = db.scalars(select(UserKey).where(UserKey.name == "garmin")).one()
        db.add(UserKey(user_id=third.id, name="garmin", secret=row.secret, last4=row.last4))
        db.flush()
        assert instance_keys.effective_for(FULL, db, third.id).garmin_personal_api_key is None


def test_each_job_runs_with_its_users_key(
    ctx: Ctx,  # noqa: F811
    second: TestClient,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    save_all(second)
    used: list[tuple[int, str]] = []
    monkeypatch.setattr(
        handlers,
        "sync_garmin",
        lambda _sessions, _store, key, _alert: lambda _session, job: used.append((job.user_id, key)),
    )
    table = handlers.default_handlers(ctx.store, ctx.sessions, settings=FULL)
    admin, other = ids(ctx.sessions)
    for user_id in (admin, other):
        with ctx.sessions.begin() as db:
            table["sync_garmin"](db, db.get_one(Job, enqueue(db, "sync_garmin", user_id=user_id)))
    assert used == [(admin, "the-admins-garmin-key"), (other, GARMIN)]


def test_the_scheduler_works_for_everyone_with_a_key(ctx: Ctx, second: TestClient) -> None:  # noqa: F811
    monday = datetime(2020, 1, 13, 10, 0, tzinfo=UTC)
    save_all(second, expires_on=(monday + timedelta(days=5)).date().isoformat())
    admin, other = ids(ctx.sessions)
    Scheduler(ctx.sessions, interval=None, owner_email="x@example.com", settings=FULL).tick(monday)
    with ctx.sessions() as db:
        queued = db.execute(
            select(Job.kind, Job.user_id).where(Job.kind.regexp_match("^(backup|ai_weekly|sync_)"))
        ).all()
    kinds = ("sync_garmin", "sync_garmin_health", "ai_weekly")
    assert sorted(map(tuple, queued)) == sorted(
        [("backup", admin), *((kind, user) for kind in kinds for user in (admin, other))]
    )


def test_alerts_go_to_each_persons_address_with_their_key(
    ctx: Ctx,  # noqa: F811
    second: TestClient,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sent: list[tuple[str, str, str]] = []
    monkeypatch.setattr(
        alerts.Email, "send", lambda self, _subject, _text: sent.append((self.api_key, self.sender, self.to))
    )
    settings = FULL.model_copy(
        update={"alert_email": "admin@example.com", "alert_from": "Zankup <hi@example.org>"}
    )
    admin, other = ids(ctx.sessions)
    alerts.lazy_email_sender(settings, ctx.sessions, other)("s", "no key yet: not sent")
    assert sent == []
    save_all(second)
    alerts.lazy_email_sender(settings, ctx.sessions, other)("s", "t")
    alerts.lazy_email_sender(settings, ctx.sessions, admin)("s", "t")
    assert sent == [
        (RESEND, "Zankup <onboarding@resend.dev>", "someone@example.com"),
        ("re_the_admins", "Zankup <hi@example.org>", "admin@example.com"),
    ]


def test_a_new_garmin_key_drops_the_old_accounts_token(ctx: Ctx, second: TestClient) -> None:  # noqa: F811
    admin, other = ids(ctx.sessions)
    until = datetime.now(UTC) + timedelta(hours=20)
    with ctx.sessions.begin() as db:
        db.execute(delete(Source).where(Source.kind == "garmin"))
        db.add_all(
            Source(user_id=u, kind="garmin", access_token=f"old-{u}", token_expires_at=until)
            for u in (admin, other)
        )
    second.put("/api/keys/garmin", json={"value": GARMIN, "expires_on": date.today().isoformat()})
    with ctx.sessions() as db:
        rows = db.scalars(select(Source).where(Source.kind == "garmin"))
        tokens = {row.user_id: row.access_token for row in rows}
    assert tokens == {admin: f"old-{admin}", other: None}
