"""E-mail alerts per user (OS-806): the key's expiry and Monday's report, with each person's own key."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from tests.test_activities import Ctx, ctx  # noqa: F401
from tests.test_admin_role import FULL, ids, second  # noqa: F401
from tests.test_user_keys import RESEND, accept_keys, save_all  # noqa: F401
from zankup import alerts
from zankup.db.models import Device, Job, SyncRun, UserSettings, WeeklyReport
from zankup.jobs import handlers
from zankup.jobs.scheduler import Scheduler

NOW = datetime(2020, 1, 14, 10, 0, tzinfo=UTC)  # a Tuesday
SETTINGS = FULL.model_copy(
    update={"alert_email": "admin@example.com", "garmin_key_expires_on": date(2020, 1, 20)}
)


@pytest.fixture
def sent(monkeypatch: pytest.MonkeyPatch) -> list[tuple[str, str, str, str]]:
    out: list[tuple[str, str, str, str]] = []
    monkeypatch.setattr(
        alerts.Email, "send", lambda self, subject, text: out.append((self.api_key, self.to, subject, text))
    )
    return out


def emails(ctx: Ctx) -> list[Job]:  # noqa: F811
    with ctx.sessions() as db:
        return list(db.scalars(select(Job).where(Job.kind == "email").order_by(Job.user_id)))


def run(ctx: Ctx) -> None:  # noqa: F811
    handle = handlers.default_handlers(ctx.store, ctx.sessions, settings=SETTINGS)["email"]
    for job in emails(ctx):
        with ctx.sessions.begin() as db:
            handle(db, db.get_one(Job, job.id))


def spanish(ctx: Ctx, user_id: int, **more: Any) -> None:  # noqa: F811
    with ctx.sessions.begin() as db:
        row = db.get(UserSettings, user_id) or UserSettings(user_id=user_id)
        row.language = "es"
        for name, value in more.items():
            setattr(row, name, value)
        db.add(row)


def tick(ctx: Ctx, when: datetime = NOW) -> None:  # noqa: F811
    Scheduler(ctx.sessions, interval=None, owner_email="x@example.com", settings=SETTINGS).tick(when)


def test_each_persons_key_expiry_goes_to_them_once(
    ctx: Ctx,  # noqa: F811
    second: TestClient,  # noqa: F811
    sent: list[tuple[str, str, str, str]],
) -> None:
    save_all(second, expires_on="2020-01-25")
    admin, other = ids(ctx.sessions)
    spanish(ctx, other)
    tick(ctx)
    tick(ctx, NOW + timedelta(days=1))
    assert [j.user_id for j in emails(ctx)] == [admin, other]
    run(ctx)
    assert [(key, to) for key, to, _, _ in sent] == [
        ("re_the_admins", "admin@example.com"),
        (RESEND, "someone@example.com"),
    ]
    assert "expires soon" in sent[0][2] and "2020-01-20" in sent[0][3]
    assert "caduca pronto" in sent[1][2] and "2020-01-25" in sent[1][3]
    assert "/settings/account" in sent[1][3]


def test_the_switch_of_the_notification_stops_the_email(ctx: Ctx, second: TestClient) -> None:  # noqa: F811
    save_all(second, expires_on="2020-01-25")
    admin, other = ids(ctx.sessions)
    spanish(ctx, other, notifications={"garmin_key": False})
    tick(ctx)
    assert [j.user_id for j in emails(ctx)] == [admin]


def test_without_a_resend_key_only_the_notification_arrives(
    ctx: Ctx,  # noqa: F811
    second: TestClient,  # noqa: F811
    sent: list[tuple[str, str, str, str]],
) -> None:
    save_all(second, expires_on="2020-01-25")
    second.delete("/api/keys/resend")
    _, other = ids(ctx.sessions)
    with ctx.sessions.begin() as db:
        db.add(Device(user_id=other, name="Phone", platform="android", push_endpoint="fcm-token"))
    tick(ctx)
    run(ctx)
    assert [to for _, to, _, _ in sent] == ["admin@example.com"]
    with ctx.sessions() as db:
        push = db.scalars(select(Job).where(Job.kind == "push", Job.user_id == other)).one()
    assert push.payload["kind"] == "garmin_key"


def test_the_weekly_report_by_email(
    ctx: Ctx,  # noqa: F811
    second: TestClient,  # noqa: F811
    sent: list[tuple[str, str, str, str]],
) -> None:
    save_all(second)
    admin, other = ids(ctx.sessions)
    with ctx.sessions.begin() as db:
        report = WeeklyReport(
            user_id=other,
            week_start=date(2020, 1, 6),
            language="es",
            status="done",
            headline="Semana {sólida}",
            summary="10 km.",
            recommendation="Descansa.",
            highlights=["Récord 5 km"],
        )
        db.add(report)
        db.flush()
        for user_id in (other, admin):  # the admin's job points at somebody else's report: never sent
            assert alerts.queue_email(db, user_id, "weekly", {"report_id": report.id}, key="weekly:1")
            assert not alerts.queue_email(db, user_id, "weekly", {"report_id": report.id}, key="weekly:1")
    run(ctx)
    [(key, to, subject, text)] = sent
    assert (key, to, subject) == (RESEND, "someone@example.com", "Tu informe semanal: Semana {sólida}")
    assert text.startswith("10 km.\n\nDescansa.\n\n- Récord 5 km\n\n") and text.endswith("/coach")


def test_a_refused_email_is_retried(
    ctx: Ctx,  # noqa: F811
    second: TestClient,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def refused(*_: object) -> None:
        raise httpx.ConnectError("no network")

    save_all(second, expires_on="2020-01-25")
    tick(ctx)
    monkeypatch.setattr(alerts.Email, "send", refused)
    with pytest.raises(httpx.ConnectError):
        run(ctx)


def test_a_wrong_resend_key_does_not_cost_the_notification(
    ctx: Ctx,  # noqa: F811
    second: TestClient,  # noqa: F811
) -> None:
    _, other = ids(ctx.sessions)
    spanish(ctx, other)
    subjects: list[str] = []

    def refused(subject: str, _: str) -> None:
        subjects.append(subject)
        raise httpx.ConnectError("refused")

    with ctx.sessions.begin() as db:
        db.add(Device(user_id=other, name="Phone", platform="android", push_endpoint="fcm-token"))
        for minute in range(3):
            when = NOW + timedelta(minutes=minute)
            run_ = SyncRun(user_id=other, trigger="cron", status="error", error="HTTP 401")
            run_.started_at = run_.finished_at = when
            db.add(run_)
        db.flush()
        alerts.notify_sync_outcome(db, other, refused)
        push = db.scalars(select(Job).where(Job.kind == "push", Job.user_id == other)).one()
        assert push.payload["kind"] == "sync_error"
    assert "ha fallado 3 veces seguidas" in subjects[0]
