"""The workers: each claims due jobs of its kinds and runs their handlers, one at a time.

They run inside the API process as background threads (Railway volumes attach to one service only, and
the raw FIT files live on the API's volume), or on their own with `python -m zankup.jobs.worker`.
Several of them, so that nobody waits for somebody else's history (OS-226, OS-811):

- LONG_WORKERS for long jobs (a whole Garmin history takes hours; uploads, exports, backups), one at a
  time per person.
- One for everyday syncs only: however many histories are loading, a sync never waits for them.
- One for imports and the rest, so the files a long sync downloads are imported while it goes on.

Within each, people take turns (`queue.claim`).

Each job runs in its own transaction together with its completion, so a crash never leaves half-done
work marked as done; a failure rolls back and is recorded in a separate transaction. While a job runs,
a heartbeat keeps its `locked_at` fresh, so a long job is never taken for one whose worker died.
"""

from __future__ import annotations

import logging
import os
import signal
import socket
import threading
import time
import traceback
from datetime import datetime, timedelta

from sqlalchemy import event, update
from sqlalchemy.orm import Session, SessionTransaction, sessionmaker

from zankup.db.models import Job
from zankup.jobs.handlers import Handler
from zankup.jobs.queue import QUEUED_KINDS, claim, complete, fail, now, requeue_stale

log = logging.getLogger("zankup.jobs")

POLL_INTERVAL_S = 2.0
MAX_IDLE_S = 5.0
STALE_CHECK_EVERY = timedelta(minutes=5)
HEARTBEAT_S = 60.0
LONG_WORKERS = 2
SYNC_KINDS = frozenset({"sync_garmin", "sync_garmin_health", "sync_google_health"})
LONG_KINDS = frozenset(
    {
        "sync_garmin",
        "sync_garmin_health",
        "sync_google_health",
        "backup",
        "move_files",
        "metrics_full",
        "import_upload",
        "export",
    }
)
# These are the whole instance's: they never hold back the admin's own work, nor wait for it.
ONE_PER_USER = LONG_KINDS - {"backup", "move_files"}


_workers: set[Worker] = set()
_workers_lock = threading.Lock()


@event.listens_for(Session, "after_commit")
def _wake_workers(session: Session) -> None:
    pending = session.info.get(QUEUED_KINDS)
    if not pending:
        return
    savepoint = session.get_nested_transaction()
    if savepoint is not None:
        # Only released savepoints contribute jobs to their parent.
        if kinds := pending.pop(savepoint, None):
            pending.setdefault(savepoint.parent, set()).update(kinds)
        return
    kinds = pending.pop(session.get_transaction(), None)
    if kinds:
        with _workers_lock:
            for worker in _workers:
                if not kinds.isdisjoint(worker.handlers):
                    worker.wake_event.set()


@event.listens_for(Session, "after_transaction_end")
def _discard_wakeup(session: Session, transaction: SessionTransaction) -> None:
    if transaction.parent is None:
        session.info.pop(QUEUED_KINDS, None)
    elif transaction.nested:
        session.info.get(QUEUED_KINDS, {}).pop(transaction, None)


class Worker:
    def __init__(
        self,
        sessions: sessionmaker[Session],
        handlers: dict[str, Handler],
        *,
        name: str | None = None,
        poll_interval_s: float = POLL_INTERVAL_S,
        heartbeat_s: float = HEARTBEAT_S,
        recent_only: bool = False,
    ) -> None:
        self.sessions, self.handlers = sessions, handlers
        self.name = name or f"{socket.gethostname()}:{os.getpid()}:{threading.get_ident()}"
        self.poll_interval_s = poll_interval_s
        self.heartbeat_s = heartbeat_s
        self.recent_only = recent_only
        self.one_per_user = ONE_PER_USER & handlers.keys()
        self._turn = 0
        self._served: dict[int, int] = {}  # each person's last turn
        self.stop_event = threading.Event()
        self.wake_event = threading.Event()
        self._last_stale_check: datetime | None = None

    def run_once(self) -> bool:
        """Process one due job. Returns False when there was nothing to do."""
        self._maybe_requeue_stale()
        with self.sessions() as session:
            job = claim(
                session,
                self.name,
                list(self.handlers),
                one_per_user=self.one_per_user,
                recent_only=self.recent_only,
                served=self._served,
            )
            session.commit()
            if job is None:
                return False
            self._turn += 1
            self._served[job.user_id] = self._turn
            job_id, kind = job.id, job.kind

        started = time.monotonic()
        done = threading.Event()
        beat = threading.Thread(target=self._heartbeat, args=(job_id, done), daemon=True)
        beat.start()
        try:
            with self.sessions() as session:
                job = session.get_one(Job, job_id)
                self.handlers[kind](session, job)
                complete(session, job)
                session.commit()
            log.info(
                "Job done",
                extra={"job_id": job_id, "kind": kind, "ms": round((time.monotonic() - started) * 1000)},
            )
        except Exception as error:
            with self.sessions() as session:
                job = session.get(Job, job_id)
                if job is None:  # its owner deleted their account meanwhile (OS-812)
                    log.info("Job gone while it ran", extra={"job_id": job_id, "kind": kind})
                    return True
                retry = fail(
                    session, job, f"{error.__class__.__name__}: {error}\n{traceback.format_exc(limit=5)}"
                )
                session.commit()
            log.warning(
                "Job failed" + (", will retry" if retry else ", giving up"),
                extra={"job_id": job_id, "kind": kind, "error": str(error)[:200]},
            )
        finally:
            done.set()
            beat.join(timeout=5)
        return True

    def _heartbeat(self, job_id: int, done: threading.Event) -> None:
        """Every `heartbeat_s` while the job runs: "still alive" (a fresh locked_at)."""
        while not done.wait(self.heartbeat_s):
            try:
                with self.sessions.begin() as session:
                    session.execute(
                        update(Job)
                        .where(Job.id == job_id, Job.status == "running", Job.locked_by == self.name)
                        .values(locked_at=now())
                    )
            except Exception:
                log.exception("Job heartbeat failed", extra={"job_id": job_id})

    def _maybe_requeue_stale(self) -> None:
        if self._last_stale_check and now() - self._last_stale_check < STALE_CHECK_EVERY:
            return
        self._last_stale_check = now()
        with self.sessions.begin() as session:
            count = requeue_stale(session)
        if count:
            log.warning("Requeued stale jobs", extra={"count": count})

    def run_forever(self) -> None:
        log.info("Worker started", extra={"worker": self.name, "kinds": sorted(self.handlers)})
        with _workers_lock:
            _workers.add(self)
        try:
            self._run_loop()
        finally:
            with _workers_lock:
                _workers.discard(self)
        log.info("Worker stopped", extra={"worker": self.name})

    def _run_loop(self) -> None:
        delay = self.poll_interval_s
        while not self.stop_event.is_set():
            # Clear before claiming so a commit during the query can't be missed.
            self.wake_event.clear()
            try:
                busy = self.run_once()
            except Exception:
                log.exception("Worker loop error")
                busy = False
            if busy or self.stop_event.is_set() or self.wake_event.wait(delay):
                delay = self.poll_interval_s
            else:
                delay = min(delay * 2, MAX_IDLE_S)

    def start_thread(self) -> threading.Thread:
        thread = threading.Thread(target=self.run_forever, name=f"zankup-worker-{self.name}", daemon=True)
        thread.start()
        return thread

    def stop(self) -> None:
        self.stop_event.set()
        self.wake_event.set()


def split(handlers: dict[str, Handler]) -> tuple[dict[str, Handler], dict[str, Handler]]:
    """The handlers for long jobs and for the rest (imports)."""
    long = {kind: handler for kind, handler in handlers.items() if kind in LONG_KINDS}
    short = {kind: handler for kind, handler in handlers.items() if kind not in LONG_KINDS}
    return long, short


def build_workers() -> list[Worker]:
    """The workers for long jobs, the one for everyday syncs and the one for the rest, sharing the pool."""
    from zankup.alerts import lazy_email_sender
    from zankup.core.config import get_settings
    from zankup.db.session import get_engine
    from zankup.jobs.handlers import default_handlers
    from zankup.storage import get_raw_store

    settings = get_settings()
    sessions = sessionmaker(get_engine(), expire_on_commit=False)
    # No Garmin key here: the handlers read it for each job, so one saved from the apps works at once.
    handlers = default_handlers(
        get_raw_store(settings), sessions, None, lazy_email_sender(settings, sessions), settings
    )
    base = f"{socket.gethostname()}:{os.getpid()}"
    long, rest = split(handlers)
    syncs = {kind: handler for kind, handler in long.items() if kind in SYNC_KINDS}
    return [
        *(Worker(sessions, long, name=f"{base}:long{n}") for n in range(1, LONG_WORKERS + 1)),
        Worker(sessions, syncs, name=f"{base}:syncs", recent_only=True),
        Worker(sessions, rest, name=f"{base}:imports"),
    ]


def main() -> None:
    from zankup.core.config import get_settings
    from zankup.core.logging import configure_logging

    settings = get_settings()
    configure_logging(settings.log_level, settings.effective_log_format)
    from zankup.jobs.scheduler import build_scheduler

    *others, last = build_workers()
    scheduler = build_scheduler()

    def stop(*_: object) -> None:
        for worker in (*others, last):
            worker.stop()
        if scheduler is not None:
            scheduler.stop()

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    if scheduler is not None:
        scheduler.start_thread()
    for worker in others:
        worker.start_thread()
    last.run_forever()


if __name__ == "__main__":
    main()
