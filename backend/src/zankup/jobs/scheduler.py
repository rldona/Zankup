"""Scheduled work: a Garmin sync every SYNC_INTERVAL_MINUTES (OS-109), daily or weekly backups at
BACKUP_HOUR_UTC (OS-114), hourly health syncs from Garmin and Google Health (OS-602, OS-603; Google's
webhooks bring data sooner when set up, OS-604), Monday's AI report at WEEKLY_REPORT_HOUR_UTC (OS-704)
and pruning of old jobs.

Not a Railway cron service: the files may be on the API's volume, which it would not see, so the schedule
lives next to the worker. Time is cut into slots of the interval, and each slot's sync job has the slot
in its dedupe key: however many times the API restarts, or however many instances run, there is at
most one sync per slot. The first tick happens at startup, so a deploy also syncs.
"""

from __future__ import annotations

import logging
import threading
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import delete, select
from sqlalchemy.orm import Session, sessionmaker

from zankup import objects
from zankup.core.config import Settings
from zankup.db.models import Job, User
from zankup.jobs.queue import enqueue
from zankup.users import ensure_owner

log = logging.getLogger("zankup.jobs")

KEEP_FINISHED = timedelta(days=14)
GARMIN_KEY_WARNING = timedelta(days=14)
TICK_S = 30.0


@dataclass(frozen=True)
class Plan:
    """What is scheduled for one person, from the services they have a key for."""

    interval: timedelta | None = None
    garmin_health: bool = False
    google_health: bool = False
    garmin_key_expires_on: date | None = None
    weekly_hour: int | None = None

    @classmethod
    def of(cls, settings: Settings) -> Plan:
        """The plan these settings (already the person's: `for_user`) call for."""
        syncs = settings.garmin_personal_api_key is not None and settings.sync_interval_minutes > 0
        on = settings.integrations()
        return cls(
            interval=timedelta(minutes=settings.sync_interval_minutes) if syncs else None,
            garmin_health=syncs,
            google_health=on["google_health"],
            garmin_key_expires_on=settings.garmin_key_expires_on if syncs else None,
            weekly_hour=settings.weekly_report_hour_utc if on["ai"] else None,
        )


class Scheduler:
    def __init__(
        self,
        sessions: sessionmaker[Session],
        *,
        interval: timedelta | None,
        owner_email: str,
        backup_hour: int | None = None,
        backup_weekday: int | None = None,
        garmin_key_expires_on: date | None = None,
        garmin_health: bool = False,
        google_health: bool = False,
        weekly_hour: int | None = None,
        tick_s: float = TICK_S,
        settings: Settings | None = None,
    ) -> None:
        # With settings, each person's plan follows their own keys in force at each tick, not those at
        # start-up. Without them, the plan given here is the admin's and nobody else has one.
        self.settings = settings
        self.plan = Plan(interval, garmin_health, google_health, garmin_key_expires_on, weekly_hour)
        self.sessions, self.owner_email, self.tick_s = sessions, owner_email, tick_s
        self.backup_hour = backup_hour
        self.backup_weekday = backup_weekday
        self.purged_hour: int | None = None
        self.stop_event = threading.Event()

    @staticmethod
    def slot(when: datetime, interval: timedelta) -> int:
        return int(when.timestamp() // interval.total_seconds())

    def queue_backup(self, session: Session, user_id: int, when: datetime) -> int | None:
        """Today's backup, due at the backup hour; one per day (the day is in the dedupe key)."""
        when = when.astimezone(UTC)
        if self.backup_hour is None:
            return None
        if self.backup_weekday is not None and when.weekday() != self.backup_weekday:
            return None
        due = when.replace(hour=self.backup_hour, minute=0, second=0, microsecond=0)
        return enqueue(
            session,
            "backup",
            user_id=user_id,
            run_after=max(due, when),
            dedupe_key=f"backup:{when.date().isoformat()}",
            max_attempts=3,
        )

    def warn_garmin_key(self, session: Session, user_id: int, when: datetime, expires: date | None) -> None:
        """A notification and an e-mail 14 days before the Garmin Personal API key expires (OS-403,
        OS-806), once per key."""
        if expires is None or not timedelta(0) <= expires - when.date() <= GARMIN_KEY_WARNING:
            return
        from zankup.alerts import queue_email
        from zankup.notify import notify

        data, key = {"date": expires.isoformat()}, f"garmin_key:{expires}"
        notify(session, user_id, "garmin_key", data, key=key)
        queue_email(session, user_id, "garmin_key", data, key=key)

    def queue_health(self, session: Session, user_id: int, when: datetime, plan: Plan) -> list[str]:
        """This hour's health syncs, for the sources that are connected and due."""
        from zankup.health import garmin, google

        hour = when.strftime("%Y%m%d%H")
        queued = []
        for kind, enabled, module in (
            ("garmin_health", plan.garmin_health, garmin),
            ("google_health", plan.google_health, google),
        ):
            if (
                enabled
                and module.due(session, user_id, when)
                and enqueue(
                    session,
                    f"sync_{kind}",
                    user_id=user_id,
                    payload={"trigger": "cron"},
                    dedupe_key=f"sync:{kind}:{user_id}:h{hour}",
                    max_attempts=2,
                )
            ):
                queued.append(kind)
        return queued

    def queue_weekly(self, session: Session, user_id: int, when: datetime, hour: int | None) -> int | None:
        """On Mondays, last week's AI report, due at the weekly hour; one per week (OS-704)."""
        if hour is None:
            return None
        from zankup.ai.weekly import queue_weekly

        return queue_weekly(session, user_id, when, hour)

    def follow_backups(self, current: Settings) -> None:
        self.backup_hour = current.backup_hour_utc if current.integrations()["backups"] else None
        self.backup_weekday = current.backup_weekday_utc

    def plan_for(self, session: Session, user: User) -> Plan:
        """This person's plan, from their own keys (OS-803): the admin's never work for anyone else."""
        if self.settings is None:
            return self.plan if user.is_admin else Plan()
        from zankup.instance_keys import effective, for_user

        return Plan.of(for_user(effective(self.settings, session), session, user))

    def queue_user(self, session: Session, user: User, when: datetime) -> int | None:
        """What is due for one person. Returns the id of the Garmin sync queued, if any."""
        plan = self.plan_for(session, user)
        job_id = slot = None
        if plan.interval is not None:
            slot = self.slot(when, plan.interval)
            job_id = enqueue(
                session,
                "sync_garmin",
                user_id=user.id,
                payload={"trigger": "cron"},
                dedupe_key=f"sync:garmin:{user.id}:{slot}",
                max_attempts=2,  # the next slot is a retry anyway
            )
        health = self.queue_health(session, user.id, when, plan)
        weekly_id = self.queue_weekly(session, user.id, when, plan.weekly_hour)
        self.warn_garmin_key(session, user.id, when, plan.garmin_key_expires_on)
        who = {"user_id": user.id}
        if job_id is not None:
            log.info("Scheduled sync queued", extra={**who, "job_id": job_id, "slot": slot})
        if health:
            log.info("Health syncs queued", extra={**who, "sources": health})
        if weekly_id is not None:
            log.info("Weekly report queued", extra={**who, "job_id": weekly_id})
        return job_id

    def queue_move(self, session: Session, user_id: int, when: datetime) -> None:
        """While there are files on the disk and a bucket for them, look once a day for any to copy
        (OS-813). At the first start with the bucket, that is at once."""
        assert self.settings is not None
        if objects.bucket(self.settings) is not None and objects.anything_on_disk(self.settings):
            day = when.astimezone(UTC).date().isoformat()
            enqueue(session, "move_files", user_id=user_id, dedupe_key=f"move_files:{day}")

    def clean_up(self, session: Session, settings: Settings, when: datetime) -> None:
        """Files nobody needs: they take room on everyone's disk (OS-811)."""
        from zankup.accounts import purge_deleted
        from zankup.api.transfers import remove_abandoned, remove_expired

        # Every request to a bucket is billed: there, once an hour is enough to catch a late file.
        hour = self.slot(when, timedelta(hours=1))
        if objects.bucket(settings) is None or hour != self.purged_hour:
            purge_deleted(session, settings)
            self.purged_hour = hour
        remove_expired(session, settings)
        remove_abandoned(session, settings, when)

    def tick(self, when: datetime | None = None) -> int | None:
        """Queue each user's work and today's backup if they are not queued yet, and prune old finished
        jobs. Returns the id of the admin's sync job queued, if any."""
        when = when or datetime.now(UTC)
        job_id = backup_id = None
        with self.sessions.begin() as session:
            if self.settings is not None:
                from zankup.instance_keys import effective

                self.follow_backups(effective(self.settings, session))
            admin = ensure_owner(session, self.owner_email)
            backup_id = self.queue_backup(session, admin.id, when)  # the whole instance's, once
            for user in session.scalars(select(User).order_by(User.id)).all():
                try:
                    with session.begin_nested():
                        queued = self.queue_user(session, user, when)
                except Exception:  # one person's trouble never holds up the others
                    log.exception("Could not schedule a user's work", extra={"user_id": user.id})
                    continue
                if user.is_admin:
                    job_id = queued
            if self.settings is not None:
                self.queue_move(session, admin.id, when)
                try:
                    with session.begin_nested():
                        self.clean_up(session, self.settings, when)
                except OSError:  # the storage does not answer: everything else goes on
                    log.exception("Could not remove old files")
            pruned = session.execute(
                delete(Job).where(Job.status.in_(("done", "failed")), Job.finished_at < when - KEEP_FINISHED)
            ).rowcount  # type: ignore[attr-defined]
        if backup_id is not None:
            log.info("Scheduled backup queued", extra={"job_id": backup_id})
        if pruned:
            log.info("Old jobs pruned", extra={"count": pruned})
        return job_id

    def run_forever(self) -> None:
        log.info("Scheduler started", extra={"backup_hour": self.backup_hour})
        while not self.stop_event.is_set():
            try:
                self.tick()
            except Exception:
                log.exception("Scheduler tick failed")
            self.stop_event.wait(self.tick_s)

    def start_thread(self) -> threading.Thread:
        thread = threading.Thread(target=self.run_forever, name="zankup-scheduler", daemon=True)
        thread.start()
        return thread

    def stop(self) -> None:
        self.stop_event.set()


def build_scheduler() -> Scheduler:
    """The scheduler. It always runs: a Garmin or Anthropic key can be saved from the apps at any time,
    and it picks the keys up at each tick."""
    from zankup.core.config import get_settings
    from zankup.db.session import get_engine

    settings = get_settings()
    return Scheduler(
        sessionmaker(get_engine(), expire_on_commit=False),
        interval=None,
        owner_email=settings.owner_email,
        settings=settings,
    )
