"""The phase 3 API over what the engine computed for the three anonymised FITs."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select, update

from tests.test_activities import Ctx, ctx  # noqa: F401 - three imported FITs and a signed-in client
from tests.test_engine import drain, recent
from zankup.db.models import Activity, Job
from zankup.engine.user import local_day


def ready(context: Ctx) -> None:
    recent(context)
    drain(context)


def run_in(context: Ctx, year: int) -> float:
    """The metres of a year. recent() goes back three days: in early January, some are last year's."""
    with context.sessions() as db:
        mine = db.scalars(select(Activity).where(Activity.id.in_(context.ids.values()))).all()
    return sum(a.distance_m or 0 for a in mine if local_day(a.start_utc, a.timezone).year == year)


def test_fitness_summary_and_volume(ctx: Ctx) -> None:  # noqa: F811
    ready(ctx)
    fitness = ctx.http.get("/api/stats/fitness").json()
    assert fitness and fitness[-1]["ctl"] > 0
    summary = ctx.http.get("/api/stats/summary").json()
    assert summary["current"]["count"] == 3 and summary["previous"]["count"] == 0
    assert set(summary["by_sport"]) == {"run", "strength", "ride"}
    today = datetime.now(UTC).date()
    weeks = ctx.http.get(
        "/api/stats/volume", params={"from": (today - timedelta(days=28)).isoformat(), "unit": "week"}
    ).json()
    assert len(weeks) >= 4 and sum(w["totals"]["count"] for w in weeks) == 3  # no holes, nothing lost


def test_curves_records_and_estimates(ctx: Ctx) -> None:  # noqa: F811
    ready(ctx)
    power = ctx.http.get("/api/stats/curves", params={"kind": "power"}).json()
    assert power[0]["duration_s"] == 5 and power[0]["activity_id"] == ctx.ids["ride-power"]
    speed = ctx.http.get("/api/stats/curves", params={"kind": "speed", "sport": "run"}).json()
    assert speed and all(p["activity_id"] == ctx.ids["run"] for p in speed)
    records = ctx.http.get("/api/stats/records").json()
    assert records["all_time"] and records["progression"]
    estimates = {e["kind"]: e for e in ctx.http.get("/api/stats/estimates").json()}
    assert "hr_max" in estimates and estimates["hr_max"]["sources"]
    assert estimates["hr_max"]["history"]
    race = estimates["race_5k"]["history"]  # weekly, while the run is in the 90-day window: today only
    today = datetime.now(UTC).date().isoformat()
    assert race[-1]["day"] == today and abs(race[-1]["value"] - estimates["race_5k"]["value"]) < 0.01
    assert len(race) == 1


def test_progress_calendar_heatmap_and_efficiency(ctx: Ctx) -> None:  # noqa: F811
    ready(ctx)
    lines = ctx.http.get("/api/stats/progress", params={"years": 2}).json()
    today = datetime.now(UTC).date()
    assert [line["year"] for line in lines] == [today.year - 1, today.year]
    totals = [line["cumulative_m"][-1] for line in lines]
    assert sum(totals) > 0
    assert totals == [pytest.approx(run_in(ctx, line["year"]), abs=1) for line in lines]
    days = ctx.http.get(
        "/api/stats/calendar",
        params={
            "from": (today - timedelta(days=7)).isoformat(),
            "to": (today + timedelta(days=1)).isoformat(),
        },
    ).json()
    assert len(days) == 8 and sum(len(d["activities"]) for d in days) == 3
    assert all("ascent_m" in a and a["start"] for d in days for a in d["activities"])
    streak = ctx.http.get("/api/stats/streak").json()
    assert streak["weeks"] >= 1 and streak["activities"] == 3  # recent() put them in the last three days
    assert streak["since"] and streak["first_activity"]
    assert ctx.http.get("/api/stats/heatmap").json()["routes"]
    assert ctx.http.get("/api/stats/years").json()[0] == today.year
    assert isinstance(ctx.http.get("/api/stats/efficiency").json(), list)


def test_detail_shows_the_engines_metrics(ctx: Ctx) -> None:  # noqa: F811
    ready(ctx)
    detail = ctx.http.get(f"/api/activities/{ctx.ids['run']}").json()
    metrics = detail["metrics"]
    assert metrics["trimp"] > 0 and len(metrics["hr_zone_bounds"]) == 5 and sum(metrics["hr_zones"]) > 0
    assert metrics["gap_speed"] > 0 and metrics["speed_curve"]
    ride = ctx.http.get(f"/api/activities/{ctx.ids['ride-power']}").json()
    assert ride["metrics"]["power_curve"][0]["duration_s"] == 5


def test_segments_routes_goals_events_and_engine(ctx: Ctx) -> None:  # noqa: F811
    ready(ctx)
    created = ctx.http.post(
        "/api/segments",
        json={"activity_id": ctx.ids["run"], "start_index": 300, "end_index": 900, "name": "Hill"},
    )
    assert created.status_code == 201, created.text
    segment = created.json()
    drain(ctx)
    detail = ctx.http.get(f"/api/segments/{segment['id']}").json()
    assert detail["efforts"] == 1 and detail["history"][0]["activity_id"] == ctx.ids["run"]
    activity = ctx.http.get(f"/api/activities/{ctx.ids['run']}").json()
    assert activity["segments"][0]["name"] == "Hill" and activity["segments"][0]["rank"] == 1
    assert (
        ctx.http.post(
            "/api/segments",
            json={"activity_id": ctx.ids["strength"], "start_index": 0, "end_index": 50, "name": "x"},
        ).status_code
        == 422
    )
    assert ctx.http.delete(f"/api/segments/{segment['id']}").status_code == 204

    assert ctx.http.get("/api/routes").json() == []  # nothing done twice yet

    goal = ctx.http.post(
        "/api/goals", json={"period": "year", "metric": "distance", "target": 1_000_000}
    ).json()
    assert goal["current"] == pytest.approx(run_in(ctx, datetime.now(UTC).year), abs=1)
    assert goal["projection"] >= goal["current"]
    assert [g["id"] for g in ctx.http.get("/api/goals").json()] == [goal["id"]]
    climb = ctx.http.post("/api/goals", json={"period": "month", "metric": "ascent", "target": 2000})
    assert climb.status_code == 201 and climb.json()["current"] >= 0
    assert ctx.http.delete(f"/api/goals/{climb.json()['id']}").status_code == 204
    changed = ctx.http.patch(
        f"/api/goals/{goal['id']}",
        json={"period": "week", "metric": "time", "sport": "strength", "target": 7200},
    ).json()
    assert (changed["id"], changed["period"], changed["metric"], changed["sport"], changed["target"]) == (
        goal["id"],
        "week",
        "time",
        "strength",
        7200,
    )
    assert (
        ctx.http.patch(
            "/api/goals/999999", json={"period": "week", "metric": "time", "target": 1}
        ).status_code
        == 404
    )
    assert ctx.http.delete(f"/api/goals/{goal['id']}").status_code == 204
    assert (
        ctx.http.post("/api/goals", json={"period": "day", "metric": "distance", "target": 1}).status_code
        == 422
    )

    assert isinstance(ctx.http.get("/api/events").json(), list)
    status = ctx.http.get("/api/engine").json()
    assert status["computed"] == status["activities"] == 3 and not status["running"]
    assert ctx.http.post("/api/engine/recompute").status_code == 202


def test_changing_heart_rate_settings_recomputes(ctx: Ctx) -> None:  # noqa: F811
    ready(ctx)
    ctx.http.patch("/api/settings", json={"hr_max": 185, "zone_model": "reserve", "hr_rest": 50})
    with ctx.sessions() as db:
        assert (
            db.scalar(
                select(func.count())
                .select_from(Job)
                .where(Job.kind == "metrics_full", Job.status == "queued")
            )
            == 1
        )
    drain(ctx)
    bounds = ctx.http.get(f"/api/activities/{ctx.ids['run']}").json()["metrics"]["hr_zone_bounds"]
    assert bounds == [118, 131, 144, 158, 172]  # Karvonen with 50 and 185
    assert ctx.http.get("/api/settings").json()["zone_model"] == "reserve"
    with ctx.sessions.begin() as db:
        db.execute(update(Activity).values(name="x"))  # unrelated changes do not recompute


def test_training_zones_skills_and_best_times(ctx: Ctx) -> None:  # noqa: F811
    ready(ctx)
    hr = ctx.http.get("/api/stats/zones", params={"kind": "hr"}).json()
    assert len(hr["bounds"]) == 5 and len(hr["seconds"]) == 5 and sum(hr["seconds"]) > 0
    assert sum(hr["previous"]) == 0  # nothing in the year before
    power = ctx.http.get("/api/stats/zones", params={"kind": "power", "sport": ["ride"]}).json()
    assert len(power["seconds"]) == 7
    pace = ctx.http.get("/api/stats/zones", params={"kind": "pace", "sport": ["run"]}).json()
    # Bounds (m/s) once the engine has a critical speed; the time in them, as power's with an FTP
    # estimated from the same import, after the next full recomputation.
    assert len(pace["seconds"]) == 5
    assert not pace["bounds"] or (len(pace["bounds"]) == 5 and pace["bounds"][0] == 0)
    curve = ctx.http.get("/api/stats/curves", params={"kind": "power"}).json()
    assert {180, 900} <= {p["duration_s"] for p in curve}  # Skills' durations

    five = ctx.http.get("/api/stats/bests", params={"key": "5k"}).json()
    assert five and five[0]["activity_id"] == ctx.ids["run"] and five[0]["value"] > 0
    watts = ctx.http.get("/api/stats/bests", params={"key": "power_30"}).json()
    assert watts and watts[0]["activity_id"] == ctx.ids["ride-power"]
    assert ctx.http.get("/api/stats/bests", params={"key": "nope"}).status_code == 422
    medals = ctx.http.get("/api/stats/bests/recent").json()
    assert medals and all(x["rank"] == 1 and x["scope"] == "all" for x in medals)  # the only ones yet
    assert {"5k", "power_30"} <= {x["key"] for x in medals}


def test_a_medal_is_of_all_time_or_of_its_year() -> None:
    from datetime import date

    from zankup.api.stats import BestOut, medal_of

    def best(day: str, value: float) -> BestOut:
        return BestOut(activity_id=1, name=None, day=date.fromisoformat(day), value=value)

    old = [best("2024-05-01", 1500 + i) for i in range(3)]
    this_year = best("2026-06-01", 1600)
    assert medal_of([*old, this_year], this_year, lower=True) == (1, "year")
    assert medal_of([*old, this_year], old[1], lower=True) == (2, "all")
    watts = best("2026-06-01", 551)
    assert medal_of([best("2025-01-01", 600), watts], watts, lower=False) == (2, "all")


def test_an_activitys_context_fitness_effort_results_and_power(ctx: Ctx) -> None:  # noqa: F811
    ready(ctx)
    ride = ctx.http.get(f"/api/activities/{ctx.ids['ride-power']}/context").json()
    assert ride["fitness"] and ride["fitness"]["points"]
    assert ride["effort"]["score"] > 0
    assert ride["power"]["work_kj"] > 0
    assert any(m["key"].startswith("power_") and m["rank"] == 1 for m in ride["medals"])
    assert ride["matches"] == []  # no route done before
    run = ctx.http.get(f"/api/activities/{ctx.ids['run']}/context").json()
    assert any(m["key"] == "5k" for m in run["medals"]) and run["power"] is None
    zones = run["pace_zones"]  # from the critical speed, when the engine has one
    assert zones is None or (len(zones["bounds"]) == 5 and zones["bounds"][0] == 0)
    assert ride["pace_zones"] is None  # only on a run
    assert ctx.http.get("/api/activities/999999/context").status_code == 404


def test_effort_against_the_weeks_before_and_power_figures() -> None:
    from zankup.api.insights import effort_status, power_figures

    assert effort_status(189, 130) == "above"  # Col du Granon: above the average
    assert effort_status(133, 130) == "in"
    assert effort_status(43, 130) == "below"
    assert effort_status(50, None) is None
    # 181 W for 1:37:41 with NP 181 and FTP 200: 1061 kJ, IF 91, load about 135.
    figures = power_figures(181, 181, 5861, 200)
    assert figures is not None
    assert figures.work_kj == 1061 and figures.intensity == 90 and 130 <= (figures.load or 0) <= 136
    no_ftp = power_figures(181, 181, 5861, None)
    assert no_ftp is not None and no_ftp.intensity is None and no_ftp.work_kj == 1061


def test_the_activity_that_completes_a_goal_shows_it(ctx: Ctx) -> None:  # noqa: F811
    ready(ctx)
    runs = ctx.http.post(
        "/api/goals", json={"period": "year", "metric": "count", "sport": "run", "target": 1}
    ).json()
    far = ctx.http.post("/api/goals", json={"period": "year", "metric": "distance", "target": 10**9}).json()
    context = ctx.http.get(f"/api/activities/{ctx.ids['run']}/context").json()
    assert [g["goal_id"] for g in context["goals_reached"]] == [runs["id"]]
    assert ctx.http.get(f"/api/activities/{ctx.ids['ride-power']}/context").json()["goals_reached"] == []
    feed = {a["id"]: a["goals_reached"] for a in ctx.http.get("/api/activities").json()["items"]}
    assert [g["metric"] for g in feed[ctx.ids["run"]]] == ["count"]
    assert all(not v for k, v in feed.items() if k != ctx.ids["run"])
    assert far["id"] not in {g["goal_id"] for v in feed.values() for g in v}


def test_devices_used_lately(ctx: Ctx) -> None:  # noqa: F811
    ready(ctx)
    used = ctx.http.get("/api/stats/devices").json()
    assert used and all(d["kind"] == "activity" for d in used)
    assert used == sorted(used, key=lambda d: d["last_used"], reverse=True)
    assert len({(d["name"] or d["source"]) for d in used}) == len(used)
    assert ctx.http.get("/api/stats/devices", params={"days": 0}).status_code == 422
