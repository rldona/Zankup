"""Several people on one instance (OS-811): nobody waits for somebody else's history, and the admin sees
how much room each one takes."""

from __future__ import annotations

import threading
import time
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, insert, select, update
from sqlalchemy.orm import Session, sessionmaker

from tests.test_activities import Ctx, ctx  # noqa: F401
from tests.test_admin_role import FULL, ids, second  # noqa: F401
from zankup import usage
from zankup.core.config import get_settings
from zankup.db.models import Activity, ExportRow, ImportRow, Job, Stream, User
from zankup.jobs.queue import ALIVE_FOR, claim, complete, enqueue, now
from zankup.jobs.scheduler import Scheduler
from zankup.jobs.worker import LONG_WORKERS, ONE_PER_USER, Worker, build_workers

HISTORY = {"trigger": "initial", "since": "2010-01-01"}


@pytest.fixture
def sessions(database: str) -> Iterator[sessionmaker[Session]]:
    engine = create_engine(database)
    factory = sessionmaker(engine, expire_on_commit=False)
    with factory.begin() as session:
        session.add_all([User(id=n, email=f"{n}@example.com") for n in (1, 2, 3)])
    yield factory
    engine.dispose()


def take(sessions: sessionmaker[Session], **kwargs: object) -> tuple[int, str] | None:
    with sessions.begin() as session:
        job = claim(session, "w", **kwargs)  # type: ignore[arg-type]
        return (job.user_id, job.kind) if job else None


def test_people_take_turns(sessions: sessionmaker[Session]) -> None:
    order: list[int] = []
    with sessions.begin() as session:
        for user_id, count in ((1, 5), (2, 2), (3, 1)):  # the first one's five were queued before
            for _ in range(count):
                enqueue(session, "work", user_id=user_id)
    worker = Worker(sessions, {"work": lambda _, job: order.append(job.user_id)})
    while worker.run_once():
        pass
    assert order == [1, 2, 3, 1, 2, 1, 1, 1]


def test_one_long_job_at_a_time_per_person(sessions: sessionmaker[Session]) -> None:
    with sessions.begin() as session:
        enqueue(session, "import_upload", user_id=1)
        enqueue(session, "export", user_id=1)
        enqueue(session, "backup", user_id=1)
        enqueue(session, "export", user_id=2)
    limit = {"one_per_user": ONE_PER_USER}
    assert take(sessions, **limit) == (1, "import_upload")
    # Not their export; the backup is the instance's, so it goes on.
    assert take(sessions, **limit) == (1, "backup")
    assert take(sessions, **limit) == (2, "export")
    assert take(sessions, **limit) is None
    with sessions.begin() as session:
        complete(session, session.scalars(select(Job).where(Job.kind == "import_upload")).one())
    assert take(sessions, **limit) == (1, "export")


def test_a_dead_workers_job_does_not_hold_its_owner_back(sessions: sessionmaker[Session]) -> None:
    with sessions.begin() as session:
        enqueue(session, "import_upload", user_id=1)
        enqueue(session, "export", user_id=1)
    limit = {"one_per_user": ONE_PER_USER}
    take(sessions, **limit)
    assert take(sessions, **limit) is None
    with sessions.begin() as session:
        session.execute(
            update(Job)
            .where(Job.status == "running")
            .values(locked_at=now() - ALIVE_FOR - timedelta(seconds=1))
        )
    assert take(sessions, **limit) == (1, "export")


def test_two_workers_at_once_never_give_one_person_two_long_jobs(sessions: sessionmaker[Session]) -> None:
    with sessions.begin() as session:
        for _ in range(4):
            enqueue(session, "export", user_id=1)
    taken: list[tuple[int, str] | None] = []
    start = threading.Barrier(4)

    def go() -> None:
        start.wait()
        taken.append(take(sessions, one_per_user=ONE_PER_USER))

    threads = [threading.Thread(target=go) for _ in range(4)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(10)
    assert sorted(taken, key=str) == [(1, "export"), None, None, None]


def test_histories_never_delay_somebody_elses_sync(
    sessions: sessionmaker[Session], monkeypatch: pytest.MonkeyPatch
) -> None:
    """The workers as the API starts them, with more histories loading than there are for long jobs."""
    release, synced = threading.Event(), threading.Event()
    histories: list[int] = []

    def sync(_: Session, job: Job) -> None:
        if "since" in job.payload:
            histories.append(job.user_id)
            release.wait(20)
        else:
            synced.set()

    kinds = ("sync_garmin", "import_upload", "backup", "ingest_fit")
    monkeypatch.setattr("zankup.jobs.handlers.default_handlers", lambda *_: dict.fromkeys(kinds, sync))
    monkeypatch.setattr("zankup.db.session.get_engine", lambda: sessions.kw["bind"])
    with sessions.begin() as session:
        session.add_all([User(id=n, email=f"{n}@example.com") for n in range(10, 10 + LONG_WORKERS)])
        session.flush()
        for n in range(LONG_WORKERS + 1):  # one more than fit at once
            enqueue(session, "sync_garmin", user_id=(1, *range(10, 20))[n], payload=HISTORY)
    workers = build_workers()
    assert [w.recent_only for w in workers].count(True) == 1
    threads = [worker.start_thread() for worker in workers]
    try:
        until = time.monotonic() + 10
        while len(histories) < LONG_WORKERS and time.monotonic() < until:
            time.sleep(0.02)
        assert len(histories) == LONG_WORKERS
        with sessions.begin() as session:
            enqueue(session, "sync_garmin", user_id=2, payload={"trigger": "button"})
        assert synced.wait(5)
        assert len(histories) == LONG_WORKERS  # the worker for syncs never takes a history
    finally:
        release.set()
        for worker in workers:
            worker.stop()
        for thread in threads:
            thread.join(10)


def test_a_long_queue_is_still_quick_to_claim(sessions: sessionmaker[Session]) -> None:
    with sessions.begin() as session:
        rows = [{"kind": "ingest_fit", "user_id": 1, "payload": {"meta": "x" * 500}} for _ in range(5000)]
        session.execute(insert(Job), rows)
        enqueue(session, "ingest_fit", user_id=2)
    began = time.monotonic()
    assert take(sessions, served={1: 1}) == (2, "ingest_fit")
    assert time.monotonic() - began < 1


def test_the_admin_sees_how_much_room_each_person_takes(
    ctx: Ctx,  # noqa: F811
    second: TestClient,  # noqa: F811
    tmp_path: Path,
) -> None:
    admin, other = ids(ctx.sessions)
    settings = FULL.model_copy(update={"data_dir": tmp_path})
    ctx.http.app.dependency_overrides[get_settings] = lambda: settings  # type: ignore[attr-defined]
    for name, size in ((f"raw/{other}/garmin/1.fit", 3000), (f"photos/{other}/a.webp", 500)):
        (tmp_path / name).parent.mkdir(parents=True)
        (tmp_path / name).write_bytes(b"x" * size)
    (tmp_path / "exports" / str(admin)).mkdir(parents=True)
    (tmp_path / "exports" / str(admin) / "1.zip").write_bytes(b"x" * 70)
    with ctx.sessions.begin() as db:
        activity = Activity(
            user_id=other,
            sport="run",
            source="garmin",
            external_id="x",
            start_utc=datetime.now(UTC),
            name="Run",
            duration_s=60,
        )
        upload = ImportRow(user_id=other, filename="a.zip", size=10_000_000)
        db.add_all([activity, upload])
        db.flush()
        db.add(
            Stream(
                activity_id=activity.id,
                user_id=other,
                encoding="json+gzip",
                series=["hr"],
                sample_count=1,
                data=b"x" * 900,
            )
        )
        upload_id = upload.id
    (tmp_path / "uploads").mkdir()
    with (tmp_path / "uploads" / f"{upload_id}.upload").open("wb") as file:
        file.truncate(10_000_000)  # announced, not received: it takes no room yet

    with ctx.sessions() as db:
        before = db.scalar(select(func.count()).select_from(Activity).where(Activity.user_id == other))
    out = ctx.http.get("/api/instance/storage").json()
    people = {p["user_id"]: p for p in out["people"]}
    theirs = people[other]
    assert (theirs["originals"], theirs["photos"]) == (3000, 500)
    assert theirs["activities"] == before
    assert theirs["temporary"] < 1_000_000
    assert theirs["total"] == sum(theirs[k] for k in ("originals", "photos", "series", "temporary"))
    assert theirs["series"] >= 900
    assert people[admin]["temporary"] == 70
    assert out["database"] > 0 and 0 < out["disk_free"] <= out["disk_total"]
    assert out["to_move"] is None  # no object storage
    assert second.get("/api/instance/storage").status_code == 403


def test_sizes_of_what_is_not_there(tmp_path: Path) -> None:
    assert usage.folder_sizes(FULL.model_copy(update={"data_dir": tmp_path / "nothing"}), "raw") == {}


def test_expired_exports_and_abandoned_uploads_leave_the_disk(ctx: Ctx, tmp_path: Path) -> None:  # noqa: F811
    _, other = ids(ctx.sessions)
    settings = FULL.model_copy(update={"data_dir": tmp_path})
    when = datetime.now(UTC)
    with ctx.sessions.begin() as db:
        rows = {
            "old_upload": ImportRow(
                user_id=other, filename="a.zip", size=9, created_at=when - timedelta(hours=14)
            ),
            "new_upload": ImportRow(user_id=other, filename="b.zip", size=9),
            "waiting": ImportRow(
                user_id=other,
                filename="c.zip",
                size=9,
                status="queued",
                created_at=when - timedelta(hours=14),
            ),
            "expired": ExportRow(
                user_id=other, status="done", path=f"{other}/1.zip", expires_at=when - timedelta(hours=1)
            ),
            "valid": ExportRow(
                user_id=other, status="done", path=f"{other}/2.zip", expires_at=when + timedelta(hours=1)
            ),
        }
        db.add_all(rows.values())
        db.flush()
        files = {
            name: tmp_path
            / (f"uploads/{row.id}.upload" if isinstance(row, ImportRow) else f"exports/{row.path}")
            for name, row in rows.items()
        }
    for file in files.values():
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_bytes(b"x" * 9)
    Scheduler(ctx.sessions, interval=None, owner_email=settings.owner_email, settings=settings).tick(when)
    assert {name for name, file in files.items() if file.exists()} == {"new_upload", "waiting", "valid"}
    with ctx.sessions() as db:
        assert db.scalar(select(func.count()).select_from(ImportRow)) == 2
        assert db.scalar(select(func.count()).select_from(ExportRow)) == 1
