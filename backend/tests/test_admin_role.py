"""The admin role (OS-802): a second person sees no instance setting and never uses the admin's keys."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, date, datetime, timedelta

import pytest
from alembic import command
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import create_engine, func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from tests.conftest import alembic_config
from tests.test_activities import SETTINGS, Ctx, ctx  # noqa: F401
from zankup import instance_keys
from zankup.auth.deps import SESSION_COOKIE
from zankup.auth.security import new_token
from zankup.core.config import get_settings
from zankup.db.models import DailyHealth, Device, Job, Source, User
from zankup.jobs import handlers
from zankup.jobs.queue import enqueue
from zankup.jobs.scheduler import Scheduler
from zankup.users import ensure_owner

# An instance with everything on: a Garmin and an Anthropic key, Resend, Google Health and backups.
FULL = SETTINGS.model_copy(
    update={
        "garmin_personal_api_key": SecretStr("the-admins-garmin-key"),
        "garmin_key_expires_on": date.today() + timedelta(days=5),
        "anthropic_api_key": SecretStr("sk-ant-the-admins"),
        "resend_api_key": SecretStr("re_the_admins"),
        "backup_s3_secret_access_key": SecretStr("s3-the-admins"),
        "backup_s3_bucket": "backups",
        "google_health_enabled": True,
        "google_client_id": "client",
        "google_client_secret": SecretStr("secret"),
    }
)


@pytest.fixture
def second(ctx: Ctx) -> Iterator[TestClient]:  # noqa: F811
    """The other user's browser, on the same instance."""
    token, digest = new_token()
    with ctx.sessions.begin() as db:
        other = db.scalars(select(User).where(User.email == "someone@example.com")).one()
        db.add(
            Device(
                user_id=other.id,
                name="Browser",
                platform="web",
                refresh_token_hash=digest,
                expires_at=datetime.now(UTC) + timedelta(hours=1),
            )
        )
    app = ctx.http.app
    app.dependency_overrides[get_settings] = lambda: FULL  # type: ignore[attr-defined]
    client = TestClient(app)
    client.cookies.set(SESSION_COOKIE, token)
    yield client


def ids(sessions: sessionmaker[Session]) -> tuple[int, int]:
    with sessions() as db:
        rows = {u.is_admin: u.id for u in db.scalars(select(User))}
    return rows[True], rows[False]


def test_me_says_who_is_the_admin(ctx: Ctx, second: TestClient) -> None:  # noqa: F811
    assert ctx.http.get("/api/auth/me").json()["is_admin"] is True
    assert second.get("/api/auth/me").json()["is_admin"] is False
    # And nobody makes themselves one by editing their profile.
    second.patch("/api/auth/me", json={"is_admin": True, "location": "Madrid"})
    assert second.get("/api/auth/me").json()["is_admin"] is False


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [
        ("GET", "/api/instance", None),
        ("PATCH", "/api/instance", {"ai_monthly_budget_usd": 500}),
        ("PUT", "/api/keys/backup_s3", {"value": "someone-elses-key"}),
        ("DELETE", "/api/keys/backup_s3", None),
    ],
)
def test_a_second_user_cannot_see_or_change_the_instance(
    ctx: Ctx,  # noqa: F811
    second: TestClient,
    method: str,
    path: str,
    body: dict[str, object] | None,
) -> None:
    answer = second.request(method, path, json=body)
    assert answer.status_code == 403
    assert "admins" not in answer.text
    assert ctx.http.get("/api/instance").status_code == 200


def test_a_second_user_cannot_use_the_admins_keys_from_the_api(
    ctx: Ctx,  # noqa: F811
    second: TestClient,
) -> None:
    assert second.post("/api/sync").status_code == 409
    garmin = second.get("/api/sources").json()[0]
    assert (garmin["configured"], garmin["key_expires_on"], garmin["expiring_soon"]) == (False, None, False)
    status = second.get("/api/ai/status").json()
    assert (status["available"], status["model"], status["budget"]) == (False, None, None)
    sources = {s["source"]: s["available"] for s in second.get("/api/wellness/settings").json()["sources"]}
    assert sources == {"garmin": False, "google_health": True, "health_connect": True}
    assert second.post("/api/wellness/sync").json() == {"queued": []}
    # Google Health needs no key: each person connects their own Google account.
    start = second.get("/api/wellness/google/start", follow_redirects=False)
    assert start.status_code == 303

    # The admin still has all of it.
    assert ctx.http.post("/api/sync").status_code == 202
    assert ctx.http.get("/api/ai/status").json()["available"] is True
    assert ctx.http.get("/api/wellness/google/start", follow_redirects=False).status_code == 303


def test_each_person_sees_only_the_health_sources_they_can_use(
    ctx: Ctx,  # noqa: F811
    second: TestClient,
) -> None:
    def shown(client: TestClient) -> list[str]:
        return [s["source"] for s in client.get("/api/wellness/settings").json()["sources"]]

    everything = ["health_connect", "garmin", "google_health"]
    assert shown(second) == everything  # the admin offers Google Health
    ctx.http.patch("/api/instance", json={"google_health_enabled": False})
    assert shown(second) == ["health_connect", "garmin"]
    assert second.get("/api/wellness/google/start", follow_redirects=False).status_code == 404
    assert shown(ctx.http) == everything  # they have the switch

    # What it sent before can still be seen and deleted.
    _, other = ids(ctx.sessions)
    with ctx.sessions.begin() as db:
        db.add(
            DailyHealth(
                user_id=other, day=date(2026, 11, 8), source="google_health", external_id="d1", steps=9000
            )
        )
    assert shown(second) == everything
    assert second.delete("/api/wellness/sources/google_health/data").status_code == 204
    assert shown(second) == ["health_connect", "garmin"]

    # Health Connect works for anyone, into their own account.
    body = {"sleep": [], "days": [{"day": "2026-11-08", "steps": 7000}]}
    assert second.post("/api/wellness/health-connect", json=body).status_code == 200
    with ctx.sessions() as db:
        rows = db.execute(
            select(DailyHealth.user_id, DailyHealth.steps).where(DailyHealth.source == "health_connect")
        )
        assert [tuple(r) for r in rows] == [(other, 7000)]


def test_jobs_never_run_for_someone_else_with_the_admins_keys(
    ctx: Ctx,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Even a job that got queued for them (a webhook, an older version) ends without using a key."""
    used: list[tuple[str, int]] = []

    def spy(kind: str):  # type: ignore[no-untyped-def]
        return lambda *_a, **_k: lambda _session, job: used.append((kind, job.user_id))

    monkeypatch.setattr(handlers, "sync_garmin", spy("sync_garmin"))
    monkeypatch.setattr(handlers, "sync_garmin_health", spy("sync_garmin_health"))
    monkeypatch.setattr("zankup.ai.summary.summary_handler", spy("ai_summary"))
    monkeypatch.setattr(
        "zankup.health.google.sync",
        lambda _sessions, _settings, user_id, **_k: used.append(("sync_google_health", user_id)),
    )
    table = handlers.default_handlers(ctx.store, ctx.sessions, settings=FULL)
    admin, other = ids(ctx.sessions)
    kinds = ("sync_garmin", "sync_garmin_health", "sync_google_health", "ai_summary")
    for user_id in (other, admin):
        for kind in kinds:
            with ctx.sessions.begin() as db:
                job_id = enqueue(db, kind, user_id=user_id)
                job = db.get_one(Job, job_id)
                table[kind](db, job)
    # Google Health works with each person's own Google account, so it runs for both.
    assert used == [("sync_google_health", other), *((kind, admin) for kind in kinds)]


def test_the_scheduler_queues_the_admins_work_and_one_backup(ctx: Ctx) -> None:  # noqa: F811
    monday = datetime(2020, 1, 13, 10, 0, tzinfo=UTC)
    admin, other = ids(ctx.sessions)
    with ctx.sessions.begin() as db:
        db.add_all([Source(user_id=u, kind="google_health", sync_cursor={}) for u in (admin, other)])
    Scheduler(ctx.sessions, interval=None, owner_email="x@example.com", settings=FULL).tick(monday)
    with ctx.sessions() as db:
        queued = db.execute(
            select(Job.kind, Job.user_id).where(Job.kind.regexp_match("^(backup|ai_weekly|sync_)"))
        ).all()
    assert sorted(map(tuple, queued)) == sorted(
        [("sync_google_health", other)]
        + [
            (kind, admin)
            for kind in ("ai_weekly", "backup", "sync_garmin", "sync_garmin_health", "sync_google_health")
        ]
    )


def test_one_users_failure_does_not_stop_the_others(
    ctx: Ctx,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    admin, other = ids(ctx.sessions)
    seen: list[int] = []
    scheduler = Scheduler(ctx.sessions, interval=timedelta(minutes=15), owner_email="x@example.com")

    def queue_user(session: Session, user: User, when: datetime) -> None:
        seen.append(user.id)
        enqueue(session, "metrics_user", user_id=user.id, dedupe_key=f"probe:{user.id}")
        if user.id == admin:
            session.execute(text("SELECT 1/0"))

    monkeypatch.setattr(scheduler, "queue_user", queue_user)
    scheduler.tick()
    assert seen == [admin, other]
    with ctx.sessions() as db:
        probes = db.scalars(select(Job.user_id).where(Job.dedupe_key.like("probe:%"))).all()
    assert probes == [other]  # the admin's half-done work was undone, the other's stayed


def test_the_keys_a_user_may_use(ctx: Ctx) -> None:  # noqa: F811
    admin, other = ids(ctx.sessions)
    with ctx.sessions() as db:
        assert instance_keys.effective_for(FULL, db, admin) == FULL
        theirs = instance_keys.effective_for(FULL, db, other)
        nobody = instance_keys.effective_for(FULL, db, 10**9)
    for settings in (theirs, nobody):
        assert all(getattr(settings, field) is None for field in instance_keys.KEY_FIELDS.values())
        on = settings.integrations()
        assert not (on["garmin"] or on["ai"] or on["email"])
    assert theirs.integrations()["google_health"] and not nobody.integrations()["google_health"]


def test_the_migration_makes_the_first_account_the_admin(empty_database: str) -> None:
    config = alembic_config(empty_database)
    command.upgrade(config, "a1f4c8e2b7d5")
    engine = create_engine(empty_database)
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO users (email) VALUES ('first@example.com'), ('second@example.com')"))
    command.upgrade(config, "head")
    with Session(engine) as db:
        assert [(u.email, u.is_admin) for u in db.scalars(select(User).order_by(User.id))] == [
            ("first@example.com", True),
            ("second@example.com", False),
        ]
        assert ensure_owner(db, "third@example.com").email == "first@example.com"
        db.add(User(email="fourth@example.com", is_admin=True))
        with pytest.raises(IntegrityError):
            db.flush()  # one admin per instance
        db.rollback()
        assert db.scalar(select(func.count()).select_from(User)) == 2
    engine.dispose()


def test_the_same_notification_reaches_each_user(ctx: Ctx) -> None:  # noqa: F811
    from zankup.notify import notify

    users = ids(ctx.sessions)
    with ctx.sessions.begin() as db:
        for user_id in users:
            db.add(
                Device(user_id=user_id, name="Phone", platform="android", push_endpoint=f"token-{user_id}")
            )
        db.flush()
        assert [notify(db, u, "sync_error", {"error": "x"}, key="sync_error:today") for u in users] == [
            True,
            True,
        ]
        assert notify(db, users[0], "sync_error", {"error": "x"}, key="sync_error:today") is False
