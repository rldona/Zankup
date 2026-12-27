"""The Coach per user (OS-805): each person's own model, budget, report hour and MCP tokens."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from tests.test_activities import Ctx, ctx  # noqa: F401
from tests.test_admin_role import FULL, ids, second  # noqa: F401
from zankup import instance_keys
from zankup.db.models import Job, LlmCall
from zankup.jobs import handlers
from zankup.jobs.queue import enqueue
from zankup.jobs.scheduler import Scheduler

DEFAULTS = {"ai_model": "claude-haiku-5-5", "ai_monthly_budget_usd": 5.0, "weekly_report_hour_utc": 6}
THEIRS = {"ai_model": "claude-sonnet-5-5", "ai_monthly_budget_usd": 2.0, "weekly_report_hour_utc": 20}


@pytest.fixture
def with_key(second: TestClient, monkeypatch: pytest.MonkeyPatch) -> TestClient:  # noqa: F811
    monkeypatch.setattr(instance_keys, "check", lambda name, value: None)
    assert second.put("/api/keys/anthropic", json={"value": "sk-ant-theirs-efgh"}).status_code == 200
    return second


def values(client: TestClient) -> dict[str, Any]:
    return {s["name"]: s["value"] for s in client.get("/api/ai/settings").json()["settings"]}


def test_each_person_has_their_own(ctx: Ctx, with_key: TestClient) -> None:  # noqa: F811
    # The admin picks the dearest model: nobody else starts paying for it.
    admins = {"ai_model": "claude-opus-5-5", "ai_monthly_budget_usd": 50, "weekly_report_hour_utc": 9}
    assert ctx.http.patch("/api/ai/settings", json=admins).status_code == 200
    assert values(ctx.http) == admins
    instance = {s["name"]: s["value"] for s in ctx.http.get("/api/instance").json()["settings"]}
    assert {name: instance[name] for name in admins} == admins
    assert values(with_key) == DEFAULTS

    out = with_key.patch("/api/ai/settings", json=THEIRS).json()
    assert {(s["name"], s["value"], s["source"]) for s in out["settings"]} == {
        (name, value, "app") for name, value in THEIRS.items()
    }
    assert out["models"] == ctx.http.get("/api/instance").json()["models"]
    assert values(ctx.http) == admins
    status = with_key.get("/api/ai/status").json()
    assert (status["model"], status["budget"]["limit_usd"]) == ("claude-sonnet-5-5", 2.0)

    # Null goes back to the default, and leaves the rest.
    with_key.patch("/api/ai/settings", json={"ai_model": None})
    assert values(with_key) == {**THEIRS, "ai_model": DEFAULTS["ai_model"]}


@pytest.mark.parametrize(
    "changes",
    [
        {"ai_model": "someone-elses-model"},
        {"ai_monthly_budget_usd": 0},
        {"ai_monthly_budget_usd": "inf"},
        {"weekly_report_hour_utc": 24},
        {"backup_keep_days": 1},
        {"ai_monthly_budget_usd": 3, "google_health_enabled": False},
    ],
)
def test_wrong_values_change_nothing(with_key: TestClient, changes: dict[str, Any]) -> None:
    assert with_key.patch("/api/ai/settings", json=changes).status_code == 422
    assert values(with_key) == DEFAULTS


def test_the_budget_counts_only_their_own_spending(ctx: Ctx, with_key: TestClient) -> None:  # noqa: F811
    admin, other = ids(ctx.sessions)
    with ctx.sessions.begin() as db:
        for user_id, cost in ((admin, 4.0), (other, 1.0)):
            call = LlmCall(user_id=user_id, purpose="coach", model="claude-haiku-5-5", cost_usd=cost)
            call.input_tokens = call.output_tokens = 10
            db.add(call)
    budget = with_key.get("/api/ai/status").json()["budget"]
    assert (budget["month_cost_usd"], budget["exceeded"]) == (1.0, False)
    with_key.patch("/api/ai/settings", json={"ai_monthly_budget_usd": 1})
    assert with_key.get("/api/ai/status").json()["budget"]["exceeded"] is True
    assert ctx.http.get("/api/ai/status").json()["budget"]["exceeded"] is False


def test_jobs_and_mondays_report_follow_them(
    ctx: Ctx,  # noqa: F811
    with_key: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    with_key.patch("/api/ai/settings", json=THEIRS)
    admin, other = ids(ctx.sessions)
    used: dict[int, tuple[str, float]] = {}
    monkeypatch.setattr(
        "zankup.ai.summary.summary_handler",
        lambda llm: lambda _db, job: used.update({job.user_id: (llm.model, llm.budget_usd)}),
    )
    table = handlers.default_handlers(ctx.store, ctx.sessions, settings=FULL)
    for user_id in (admin, other):
        with ctx.sessions.begin() as db:
            table["ai_summary"](db, db.get_one(Job, enqueue(db, "ai_summary", user_id=user_id)))
    assert used == {admin: ("claude-haiku-5-5", 5.0), other: ("claude-sonnet-5-5", 2.0)}

    monday = datetime(2020, 1, 13, 1, 0, tzinfo=UTC)
    Scheduler(ctx.sessions, interval=None, owner_email="x@example.com", settings=FULL).tick(monday)
    with ctx.sessions() as db:
        due = {j.user_id: j.run_after.hour for j in db.scalars(select(Job).where(Job.kind == "ai_weekly"))}
    assert due == {admin: 6, other: 20}


def test_mcp_tokens_are_each_persons(ctx: Ctx, second: TestClient) -> None:  # noqa: F811
    theirs = second.post("/api/ai/tokens", json={"name": "Claude"}).json()  # no Anthropic key needed
    assert [t["id"] for t in second.get("/api/ai/tokens").json()] == [theirs["id"]]
    assert ctx.http.get("/api/ai/tokens").json() == []
    assert ctx.http.delete(f"/api/ai/tokens/{theirs['id']}").status_code == 404
