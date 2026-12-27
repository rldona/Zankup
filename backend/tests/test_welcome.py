"""The Welcome (OS-808): what a new account still needs, finishing it, and who never sees it."""

from __future__ import annotations

from datetime import UTC, date, datetime

from alembic import command
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text, update

from tests.conftest import alembic_config
from tests.test_activities import Ctx, ctx  # noqa: F401
from tests.test_admin_role import ids, second  # noqa: F401
from zankup.db.models import Activity, DailyHealth, Goal, ImportRow, User

YOU = {"display_name": "Someone", "birth_date": "1990-05-01", "weight_kg": 68, "sports": ["ride", "run"]}


def test_a_new_account_goes_through_the_welcome(second: TestClient) -> None:  # noqa: F811
    assert second.get("/api/auth/me").json()["welcomed"] is False
    state = second.get("/api/welcome").json()
    assert state["done"] is False and state["garmin"] is False
    assert {"birth_date", "weight_kg", "hr_max", "sports"} <= set(state["missing"])
    refused = second.post("/api/welcome/finish")
    assert refused.status_code == 409 and "hr_max" in refused.json()["detail"]

    me = second.patch("/api/auth/me", json=YOU).json()
    assert me["sports"] == ["run", "ride"]  # always in the same order
    assert second.get("/api/welcome").json()["missing"] == ["hr_max"]
    second.patch("/api/settings", json={"hr_max": 188})
    assert second.get("/api/welcome").json()["missing"] == []

    # Activities are not waited for: a Strava export takes hours.
    assert second.post("/api/welcome/finish").json()["welcomed"] is True
    assert second.get("/api/auth/me").json()["welcomed"] is True
    assert second.get("/api/welcome").json()["done"] is True
    assert second.post("/api/welcome/finish").status_code == 200  # twice is fine


def test_it_sees_only_ones_own_activities_and_imports(ctx: Ctx, second: TestClient) -> None:  # noqa: F811
    admin, other = ids(ctx.sessions)
    with ctx.sessions.begin() as db:
        db.execute(update(Activity).values(user_id=admin))
        db.add(ImportRow(user_id=admin, filename="a.zip", size=1, status="running"))
    state = second.get("/api/welcome").json()
    assert state["activities"] is False and state["importing"] is False
    with ctx.sessions.begin() as db:
        db.add(ImportRow(user_id=other, filename="b.zip", size=1, status="queued"))
        db.add(
            Activity(
                user_id=other,
                sport="run",
                source="garmin",
                external_id="x",
                start_utc=datetime.now(UTC),
                name="Run",
                duration_s=60,
            )
        )
    state = second.get("/api/welcome").json()
    assert state["activities"] is True and state["importing"] is True


def test_the_first_steps_tick_off_ones_own_health_and_goals(ctx: Ctx, second: TestClient) -> None:  # noqa: F811
    admin, other = ids(ctx.sessions)

    def add(user_id: int) -> None:
        with ctx.sessions.begin() as db:
            db.add(
                DailyHealth(user_id=user_id, source="garmin", external_id="d", day=date(2026, 12, 1), steps=9)
            )
            db.add(Goal(user_id=user_id, period="week", metric="distance", target=20000))

    add(admin)
    state = second.get("/api/welcome").json()
    assert state["health"] is False and state["goal"] is False
    add(other)
    state = second.get("/api/welcome").json()
    assert state["health"] is True and state["goal"] is True


def test_sports_can_be_cleared_and_unknown_ones_are_refused(second: TestClient) -> None:  # noqa: F811
    assert second.patch("/api/auth/me", json={"sports": ["quidditch"]}).status_code == 422
    second.patch("/api/auth/me", json={"sports": ["run"]})
    assert second.patch("/api/auth/me", json={"sports": []}).json()["sports"] == []
    assert "sports" in second.get("/api/welcome").json()["missing"]


def test_it_needs_a_session(ctx: Ctx) -> None:  # noqa: F811
    ctx.http.cookies.clear()
    assert ctx.http.get("/api/welcome").status_code == 401
    assert ctx.http.post("/api/welcome/finish").status_code == 401


def test_accounts_from_before_skip_it(database: str) -> None:
    config = alembic_config(database)
    command.downgrade(config, "d5e9a2b7c4f1")
    engine = create_engine(database)
    with engine.begin() as db:
        db.execute(text("INSERT INTO users (email) VALUES ('before@example.com')"))
    command.upgrade(config, "head")
    with engine.begin() as db:
        db.execute(text("INSERT INTO users (email) VALUES ('after@example.com')"))
        found = db.execute(text("SELECT email, welcomed_at IS NOT NULL FROM users"))
        rows = {email: welcomed for email, welcomed in found}
    engine.dispose()
    assert rows == {"before@example.com": True, "after@example.com": False}
    assert User.__table__.c.welcomed_at.nullable
