"""Scheduled syncs: one job per slot, pruning, and the sync job running a real (mocked) sync."""

import threading
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta, timezone
from pathlib import Path

import pytest
import respx
from sqlalchemy import create_engine, func, select, update
from sqlalchemy.orm import Session, sessionmaker

from tests.test_sync import garmin_api  # noqa: F401 - fixture serving the scrubbed Garmin page and FITs
from zankup.db.models import Activity, Job, SyncRun
from zankup.jobs.handlers import default_handlers
from zankup.jobs.queue import enqueue
from zankup.jobs.scheduler import Scheduler
from zankup.jobs.worker import MAX_IDLE_S, Worker, _workers, _workers_lock
from zankup.storage import LocalRawStore
from zankup.users import ensure_owner

T0 = datetime(2020, 1, 11, 10, 0, tzinfo=UTC)


@pytest.fixture
def sessions(database: str) -> Iterator[sessionmaker[Session]]:
    engine = create_engine(database)
    yield sessionmaker(engine, expire_on_commit=False)
    engine.dispose()


def scheduler(sessions: sessionmaker[Session]) -> Scheduler:
    return Scheduler(sessions, interval=timedelta(minutes=15), owner_email="owner@example.com")


def jobs(sessions: sessionmaker[Session], kind: str) -> int:
    with sessions() as session:
        return session.scalar(select(func.count()).select_from(Job).where(Job.kind == kind)) or 0


def test_one_sync_per_slot_however_many_ticks(sessions: sessionmaker[Session]) -> None:
    s = scheduler(sessions)
    assert s.tick(T0) is not None
    assert s.tick(T0 + timedelta(minutes=5)) is None  # same 15-minute slot
    assert s.tick(T0 + timedelta(minutes=14, seconds=59)) is None
    assert s.tick(T0 + timedelta(minutes=15)) is not None  # next slot
    assert jobs(sessions, "sync_garmin") == 2


def test_a_restarted_api_does_not_queue_twice(sessions: sessionmaker[Session]) -> None:
    assert scheduler(sessions).tick(T0) is not None
    assert scheduler(sessions).tick(T0 + timedelta(seconds=30)) is None  # a new Scheduler, same slot


def test_old_finished_jobs_are_pruned(sessions: sessionmaker[Session]) -> None:
    s = scheduler(sessions)
    s.tick(T0)
    with sessions.begin() as session:
        session.execute(update(Job).values(status="done", finished_at=T0 - timedelta(days=15)))
    s.tick(T0 + timedelta(minutes=15))
    with sessions() as session:
        assert [j.status for j in session.scalars(select(Job))] == ["queued"]


def test_the_sync_job_runs_a_sync_and_queues_imports(
    sessions: sessionmaker[Session],
    garmin_api: respx.Router,  # noqa: F811
    tmp_path: Path,
) -> None:
    scheduler(sessions).tick()
    store = LocalRawStore(tmp_path)
    worker = Worker(sessions, default_handlers(store, sessions, "test-key"))
    with (
        sessions.begin() as session
    ):  # the first sync looks 30 days back from today; widen it for the fixtures
        session.execute(update(Job).values(payload={"trigger": "cron", "since": "2020-01-01"}))
    processed = 0
    while worker.run_once():
        processed += 1
    assert processed == 7  # the sync, the three imports it queued and their metrics
    with sessions() as session:
        assert session.scalar(select(func.count()).select_from(Activity)) == 3
        run = session.scalars(select(SyncRun)).one()
        assert run.trigger == "cron" and run.status == "success"


def test_without_garmin_key_there_is_no_sync_handler(tmp_path: Path) -> None:
    assert "sync_garmin" not in default_handlers(LocalRawStore(tmp_path))


def test_one_backup_a_day_at_the_backup_hour(sessions: sessionmaker[Session]) -> None:
    s = Scheduler(sessions, interval=None, owner_email="owner@example.com", backup_hour=3)
    night = datetime(2026, 11, 8, 1, 0, tzinfo=UTC)
    assert s.tick(night) is None  # no sync job: syncs are off
    s.tick(night + timedelta(hours=5))  # same day: already queued
    s.tick(night + timedelta(days=1, hours=9))  # next day, after the hour: due straight away
    with sessions() as session:
        backups = session.scalars(select(Job).where(Job.kind == "backup").order_by(Job.id)).all()
    assert [b.run_after for b in backups] == [
        datetime(2026, 11, 8, 3, 0, tzinfo=UTC),
        datetime(2026, 11, 9, 10, 0, tzinfo=UTC),
    ]
    assert jobs(sessions, "sync_garmin") == 0


def test_a_backup_that_keeps_failing_sends_an_email(sessions: sessionmaker[Session], tmp_path: Path) -> None:
    from zankup.core.config import Settings

    settings = Settings(  # type: ignore[call-arg]
        _env_file=None, backup_dir=tmp_path / "backups", data_dir=tmp_path, pg_dump_command="false"
    )
    sent: list[str] = []
    handlers = default_handlers(
        LocalRawStore(tmp_path), alert=lambda subject, _: sent.append(subject), settings=settings
    )
    Scheduler(sessions, interval=None, owner_email="owner@example.com", backup_hour=0).tick(T0)
    worker = Worker(sessions, handlers)
    for attempt in range(3):
        with sessions.begin() as session:
            session.execute(update(Job).values(run_after=T0))
        assert worker.run_once()
        assert len(sent) == (1 if attempt == 2 else 0)  # only on the last attempt
    assert sent == ["Zankup: the scheduled backup failed"]
    with sessions() as session:
        assert session.scalars(select(Job.status)).one() == "failed"


def backup_jobs(sessions: sessionmaker[Session]) -> list[Job]:
    with sessions() as session:
        return list(session.scalars(select(Job).where(Job.kind == "backup").order_by(Job.id)))


def test_weekly_backup_runs_only_on_its_utc_weekday(sessions: sessionmaker[Session]) -> None:
    s = Scheduler(sessions, interval=None, owner_email="owner@example.com", backup_hour=3, backup_weekday=0)
    sunday = datetime(2026, 11, 8, 12, 0, tzinfo=UTC)
    s.tick(sunday)
    assert backup_jobs(sessions) == []
    s.tick(sunday + timedelta(days=1, hours=-10))  # Monday 02:00 UTC: queued, due at 03:00
    assert [b.run_after for b in backup_jobs(sessions)] == [datetime(2026, 11, 9, 3, 0, tzinfo=UTC)]
    s.tick(datetime(2026, 11, 9, 20, 0, tzinfo=UTC))  # same Monday: deduplicated
    s.tick(datetime(2026, 11, 10, 3, 0, tzinfo=UTC))  # Tuesday: nothing
    assert len(backup_jobs(sessions)) == 1
    s.tick(datetime(2026, 11, 16, 3, 0, tzinfo=UTC))  # next Monday
    assert len(backup_jobs(sessions)) == 2


def test_weekday_is_evaluated_in_utc_not_local_time(sessions: sessionmaker[Session]) -> None:
    s = Scheduler(sessions, interval=None, owner_email="owner@example.com", backup_hour=3, backup_weekday=0)
    plus_two = timezone(timedelta(hours=2))
    s.tick(datetime(2026, 11, 9, 1, 0, tzinfo=plus_two))  # Sunday 23:00 UTC although Monday locally
    assert backup_jobs(sessions) == []
    s.tick(datetime(2026, 11, 9, 5, 0, tzinfo=plus_two))  # Monday 03:00 UTC
    assert [b.run_after for b in backup_jobs(sessions)] == [datetime(2026, 11, 9, 3, 0, tzinfo=UTC)]


def test_backup_without_weekday_stays_daily(sessions: sessionmaker[Session]) -> None:
    s = Scheduler(sessions, interval=None, owner_email="owner@example.com", backup_hour=3)
    for day in (8, 9, 10):
        s.tick(datetime(2026, 11, day, 4, 0, tzinfo=UTC))
    assert len(backup_jobs(sessions)) == 3


def test_backup_weekday_setting_is_validated() -> None:
    from pydantic import ValidationError

    from zankup.core.config import Settings

    assert Settings(_env_file=None).backup_weekday_utc is None
    assert Settings(_env_file=None, backup_weekday_utc=6).backup_weekday_utc == 6
    with pytest.raises(ValidationError):
        Settings(_env_file=None, backup_weekday_utc=7)


def idle_worker(sessions: sessionmaker[Session], kinds: tuple[str, ...] = ("backup",)) -> Worker:
    return Worker(sessions, {kind: (lambda _session, _job: None) for kind in kinds}, poll_interval_s=2.0)


def test_idle_worker_backs_off_up_to_the_cap(sessions: sessionmaker[Session]) -> None:
    class Recording(threading.Event):
        """Stands in for the sleep: records the delays and stops the worker after a few."""

        def __init__(self, worker: Worker) -> None:
            super().__init__()
            self.worker, self.delays = worker, []  # type: ignore[var-annotated]

        def wait(self, timeout: float | None = None) -> bool:
            self.delays.append(timeout)
            if len(self.delays) == 5:
                self.worker.stop_event.set()
            return False

    worker = idle_worker(sessions)
    worker.wake_event = recording = Recording(worker)
    worker.run_forever()  # empty queue: every poll is idle
    assert recording.delays == [2.0, 4.0, MAX_IDLE_S, MAX_IDLE_S, MAX_IDLE_S]


def test_stop_wakes_a_sleeping_worker(sessions: sessionmaker[Session]) -> None:
    worker = idle_worker(sessions)
    worker.poll_interval_s = 60  # it would sleep a minute without the wake-up
    thread = worker.start_thread()
    worker.stop()
    thread.join(timeout=5)
    assert not thread.is_alive()


def test_commit_wakes_matching_workers_only(sessions: sessionmaker[Session]) -> None:
    backups, syncs = idle_worker(sessions, ("backup",)), idle_worker(sessions, ("sync_garmin",))
    with _workers_lock:
        _workers.update({backups, syncs})
    try:
        with sessions.begin() as session:
            user_id = ensure_owner(session, "owner@example.com").id
            enqueue(session, "backup", user_id=user_id, dedupe_key="wake:1")
            assert not backups.wake_event.is_set()  # not visible until commit
        assert backups.wake_event.is_set()
        assert not syncs.wake_event.is_set()
    finally:
        with _workers_lock:
            _workers.difference_update({backups, syncs})


@pytest.mark.parametrize("parent_job, release", [(False, False), (True, False), (False, True)])
def test_savepoint_wakes_only_committed_jobs(
    sessions: sessionmaker[Session], parent_job: bool, release: bool
) -> None:
    backups, syncs = idle_worker(sessions), idle_worker(sessions, ("sync_garmin",))
    with _workers_lock:
        _workers.update({backups, syncs})
    try:
        with sessions.begin() as session:
            user_id = ensure_owner(session, "owner@example.com").id
            if parent_job:
                enqueue(session, "sync_garmin", user_id=user_id)
            with session.begin_nested() as savepoint:
                enqueue(session, "backup", user_id=user_id)
                if not release:
                    savepoint.rollback()
            assert not backups.wake_event.is_set()
            assert not syncs.wake_event.is_set()
        assert jobs(sessions, "sync_garmin") == int(parent_job)
        assert jobs(sessions, "backup") == int(release)
        assert syncs.wake_event.is_set() is parent_job
        assert backups.wake_event.is_set() is release
    finally:
        with _workers_lock:
            _workers.difference_update({backups, syncs})


def test_rollback_and_duplicates_do_not_wake(sessions: sessionmaker[Session]) -> None:
    worker = idle_worker(sessions)
    with _workers_lock:
        _workers.add(worker)
    try:
        with sessions() as session:
            user_id = ensure_owner(session, "owner@example.com").id
            session.commit()
            enqueue(session, "backup", user_id=user_id, dedupe_key="wake:2")
            session.rollback()
        assert not worker.wake_event.is_set()
        assert jobs(sessions, "backup") == 0

        with sessions.begin() as session:  # a savepoint released inside a transaction that rolls back
            with session.begin_nested():
                enqueue(session, "backup", user_id=user_id, dedupe_key="wake:3")
            assert not worker.wake_event.is_set()
            session.rollback()
        assert not worker.wake_event.is_set()

        with sessions.begin() as session:
            enqueue(session, "backup", user_id=user_id, dedupe_key="wake:4")
        assert worker.wake_event.is_set()
        worker.wake_event.clear()
        with sessions.begin() as session:  # duplicate: nothing was queued, nothing wakes
            assert enqueue(session, "backup", user_id=user_id, dedupe_key="wake:4") is None
        assert not worker.wake_event.is_set()
    finally:
        with _workers_lock:
            _workers.discard(worker)
