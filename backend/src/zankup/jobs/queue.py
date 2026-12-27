"""A job queue in Postgres, without extra infrastructure.

- `enqueue` adds a job, optionally with a dedupe key so the same work is never queued twice.
- `claim` takes the next due job with `FOR UPDATE SKIP LOCKED`, so several workers never take the
  same job. People take turns, and long jobs run one at a time per person (OS-811).
- `complete` and `fail` close it; a failure is retried with exponential backoff until `max_attempts`.
- `requeue_stale` gives back jobs whose worker died mid-run (locked for longer than `stale_after`).
"""

from __future__ import annotations

from collections.abc import Collection, Mapping
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import func, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from zankup.db.models import Job

BACKOFF_BASE = timedelta(seconds=30)
BACKOFF_MAX = timedelta(hours=1)
STALE_AFTER = timedelta(minutes=15)
ALIVE_FOR = timedelta(minutes=3)  # a running job renews its lock every minute
CLAIM_LOCK = 0x05_9E_C1  # advisory lock taken to claim kinds limited to one per person
QUEUED_KINDS = "zankup.queued_kinds"


def now() -> datetime:
    return datetime.now(UTC)


def backoff(attempt: int) -> timedelta:
    """30 s, 1 min, 2 min, 4 min… capped at one hour."""
    delay: timedelta = BACKOFF_BASE * (2 ** max(attempt - 1, 0))
    return min(delay, BACKOFF_MAX)


def enqueue(
    session: Session,
    kind: str,
    *,
    user_id: int,
    payload: dict[str, Any] | None = None,
    run_after: datetime | None = None,
    dedupe_key: str | None = None,
    max_attempts: int = 5,
) -> int | None:
    """Queue a job and return its id, or None if a job with the same dedupe key already exists."""
    statement = (
        insert(Job)
        .values(
            kind=kind,
            user_id=user_id,
            payload=payload or {},
            run_after=run_after or now(),
            dedupe_key=dedupe_key,
            max_attempts=max_attempts,
        )
        .on_conflict_do_nothing(index_elements=["dedupe_key"])
        .returning(Job.id)
    )
    job_id = session.scalar(statement)
    if job_id is not None:
        transaction = session.get_nested_transaction() or session.get_transaction()
        session.info.setdefault(QUEUED_KINDS, {}).setdefault(transaction, set()).add(kind)
    return job_id


def claim(
    session: Session,
    worker: str,
    kinds: Collection[str] | None = None,
    *,
    one_per_user: Collection[str] = (),
    recent_only: bool = False,
    served: Mapping[int, int] | None = None,
) -> Job | None:
    """Lock and return the next due job, marking it running. The caller commits.

    People take turns (OS-811): the job is the oldest due of whoever this worker has gone longest without
    serving (`served`: a growing number per user, none for never), so a thousand jobs of one person never
    stand in front of another's. Of the `one_per_user` kinds, a person has one running at a time.
    `recent_only` leaves out the jobs that load a history (those with a `since`).
    """
    due = [Job.status == "queued", Job.run_after <= now()]
    if kinds:
        due.append(Job.kind.in_(kinds))
    if recent_only:
        due.append(~Job.payload.has_key("since"))
    if one_per_user:
        # Counting what runs and claiming must be one step, or two workers would give someone two. It is
        # held until the caller commits, which is at once.
        session.execute(select(func.pg_advisory_xact_lock(CLAIM_LOCK)))
        # A lock with no heartbeat is a dead worker's: it must not hold its owner's other jobs back.
        busy = select(Job.user_id).where(
            Job.status == "running", Job.kind.in_(one_per_user), Job.locked_at > now() - ALIVE_FOR
        )
        due.append(or_(Job.kind.not_in(one_per_user), Job.user_id.not_in(busy)))
    waiting = session.execute(
        select(Job.user_id).where(*due).group_by(Job.user_id).order_by(func.min(Job.run_after), Job.user_id)
    ).scalars()
    for user_id in sorted(waiting, key=lambda user: (served or {}).get(user, 0)):
        job = session.scalar(
            select(Job)
            .where(*due, Job.user_id == user_id)
            .order_by(Job.run_after, Job.id)
            .limit(1)
            .with_for_update(skip_locked=True)
        )
        if job is None:
            continue  # another worker has just taken it
        job.status, job.locked_by, job.locked_at = "running", worker, now()
        job.attempts += 1
        session.flush()
        return job
    return None


def complete(session: Session, job: Job) -> None:
    job.status, job.finished_at, job.locked_by, job.locked_at = "done", now(), None, None
    job.last_error = None


def fail(session: Session, job: Job, error: str) -> bool:
    """Record a failure. Returns True if the job will be retried, False if it gave up."""
    job.last_error = error[:2000]
    job.locked_by, job.locked_at = None, None
    if job.attempts < job.max_attempts:
        job.status, job.run_after = "queued", now() + backoff(job.attempts)
        return True
    job.status, job.finished_at = "failed", now()
    return False


def requeue_stale(session: Session, stale_after: timedelta = STALE_AFTER) -> int:
    """Put back jobs left running by a worker that died. Returns how many."""
    result = session.execute(
        update(Job)
        .where(Job.status == "running", or_(Job.locked_at.is_(None), Job.locked_at < now() - stale_after))
        .values(status="queued", locked_by=None, locked_at=None, run_after=now())
    )
    return result.rowcount or 0  # type: ignore[attr-defined]
