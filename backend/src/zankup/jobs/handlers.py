"""What each job kind does. A handler gets a session (committed by the worker with the job) and the job."""

from __future__ import annotations

import logging
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy.orm import Session, sessionmaker

from zankup import objects
from zankup.alerts import Sender, email_handler, lazy_email_sender
from zankup.core.config import Settings
from zankup.db.models import ImportRow, Job
from zankup.ingest import ingest_file
from zankup.storage import RawStore

log = logging.getLogger("zankup.jobs")

Handler = Callable[[Session, Job], None]


RECENT = timedelta(days=2)  # only these are "new": a history backfill never notifies


def notify_new_activity(session: Session, user_id: int, activity_id: int) -> None:
    from zankup.db.models import Activity
    from zankup.notify import notify

    activity = session.get(Activity, activity_id)
    if activity is None or datetime.now(UTC) - activity.start_utc > RECENT:
        return
    notify(
        session,
        user_id,
        "activity",
        {
            "activity_id": activity.id,
            "name": activity.name,
            "distance_m": activity.distance_m,
            "duration_s": activity.moving_s or activity.duration_s,
        },
        key=f"activity:{activity.id}",
    )


def ingest_stored_fit(store: RawStore) -> Handler:
    """Import a FIT file that is already in the raw store (downloaded by the sync, OS-108).

    Payload: source, external_id, key, optional meta (source metadata) and reprocess.
    """

    def handle(session: Session, job: Job) -> None:
        payload: dict[str, Any] = job.payload
        key = str(payload["key"])
        result = ingest_file(
            session,
            store,
            user_id=job.user_id,
            source=payload["source"],
            external_id=str(payload["external_id"]),
            data=store.get(key),
            fmt=key.rsplit(".", 1)[-1] if key.endswith((".tcx", ".gpx")) else "fit",
            meta=payload.get("meta"),
            reprocess=bool(payload.get("reprocess", False)),
        )
        if result.created or result.merged:
            notify_new_activity(session, job.user_id, result.activity_id)

    return handle


def sync_garmin(
    sessions: sessionmaker[Session], store: RawStore, api_key: str, alert: Sender | None = None
) -> Handler:
    """Run a Garmin sync (OS-108) for the job's user.

    Payload: optional trigger, since (YYYY-MM-DD) and run_id (a `queued` run created by the Sync button,
    OS-112). The sync manages its own transactions.

    - Scheduled syncs: a sync already in progress is not an error (the next slot catches up).
    - Button syncs: if another sync holds the lock, the job is retried shortly, so the run the client is
      polling still happens; a sync that fails is recorded on the run and not retried (the user sees the
      error and can press again).
    """
    from datetime import UTC, date, datetime

    from zankup.db.models import SyncRun
    from zankup.sync.garmin import GarminClient
    from zankup.sync.orchestrator import SyncAlreadyRunning, run_sync
    from zankup.sync.tokens import DbTokenCache

    def give_up(run_id: int, error: str) -> None:
        with sessions.begin() as session:
            run = session.get(SyncRun, run_id)
            if run is not None and run.status in ("queued", "running"):
                run.status, run.finished_at, run.error = "error", datetime.now(UTC), error

    def handle(_: Session, job: Job) -> None:
        since = job.payload.get("since")
        run_id = job.payload.get("run_id")
        garmin = GarminClient(api_key, DbTokenCache(sessions, job.user_id))
        try:
            run_sync(
                sessions,
                store,
                garmin,
                user_id=job.user_id,
                trigger=str(job.payload.get("trigger", "cron")),
                since=date.fromisoformat(since) if since else None,
                run_id=int(run_id) if run_id is not None else None,
                alert=alert,
            )
        except SyncAlreadyRunning:
            if run_id is None:
                log.info("Sync skipped: another one is running", extra={"job_id": job.id})
                return
            if job.attempts < job.max_attempts:
                raise  # the worker retries it with backoff once the other sync is done
            give_up(int(run_id), "Another sync kept running; try again later")
        except Exception as error:
            if run_id is None:
                raise
            give_up(int(run_id), str(error)[:2000])  # run_sync has usually recorded it already
            log.warning("Button sync failed", extra={"job_id": job.id, "error": str(error)[:200]})

    return handle


def sync_garmin_health(sessions: sessionmaker[Session], api_key: str) -> Handler:
    """Sleep, HRV, resting HR and steps from Garmin (OS-602). Payload: optional since (YYYY-MM-DD)."""
    from datetime import date

    from zankup.health.garmin import sync_health
    from zankup.sync.garmin import GarminClient
    from zankup.sync.tokens import DbTokenCache

    def handle(_: Session, job: Job) -> None:
        since = job.payload.get("since")
        client = GarminClient(api_key, DbTokenCache(sessions, job.user_id))
        sync_health(sessions, client, job.user_id, since=date.fromisoformat(since) if since else None)

    return handle


def sync_google_health(sessions: sessionmaker[Session], store: RawStore, settings: Settings) -> Handler:
    """Sleep, daily figures and activities from the Google Health API (OS-603). Payload: optional since."""
    from datetime import date

    from zankup.health.google import sync
    from zankup.instance_keys import effective_for

    def handle(session: Session, job: Job) -> None:
        current = effective_for(settings, session, job.user_id)
        if not current.integrations()["google_health"]:
            log.info("Google Health sync skipped: turned off", extra={"job_id": job.id})
            return
        since = job.payload.get("since")
        start = date.fromisoformat(since) if since else None
        sync(sessions, current, job.user_id, since=start, store=store)

    return handle


def backup(settings: Settings, alert: Sender | None = None) -> Handler:
    """The scheduled backup (OS-114). On its last failed attempt it e-mails the owner."""
    from zankup.accounts import deleted_ids
    from zankup.backup import backup_store, run_backup
    from zankup.instance_keys import effective

    def handle(session: Session, job: Job) -> None:
        current = effective(settings, session)  # S3 and keep-days saved from the apps apply at once
        store = backup_store(current)
        if store is None:
            log.info("Backup skipped: not configured", extra={"job_id": job.id})
            return
        try:
            run_backup(current, store, deleted_users=deleted_ids(session))
        except Exception as error:
            if job.attempts >= job.max_attempts and alert is not None:
                try:
                    alert(
                        "Zankup: the scheduled backup failed",
                        f"The scheduled backup failed after {job.attempts} attempts."
                        f"\n\nError:\n{str(error)[:2000]}",
                    )
                except Exception:
                    log.exception("Could not send the backup alert")
            raise

    return handle


def default_handlers(
    store: RawStore,
    sessions: sessionmaker[Session] | None = None,
    garmin_api_key: str | None = None,
    alert: Sender | None = None,
    settings: Settings | None = None,
) -> dict[str, Handler]:
    from zankup.engine import run as engine

    handlers: dict[str, Handler] = {
        "ingest_fit": ingest_stored_fit(store),
        "metrics_activity": engine.metrics_activity,
        "metrics_user": engine.metrics_user,
        "segment_search": engine.segment_search,
    }
    if sessions is not None:
        handlers["metrics_full"] = engine.metrics_full(sessions)
    if sessions is not None and garmin_api_key:
        handlers["sync_garmin"] = sync_garmin(sessions, store, garmin_api_key, alert)
        handlers["sync_garmin_health"] = sync_garmin_health(sessions, garmin_api_key)
    elif sessions is not None and settings is not None:
        # The worker: the key is read for each job, so one saved from the apps works at once.
        handlers["sync_garmin"] = _with_garmin_key(
            settings,
            lambda key, user_id: sync_garmin(
                sessions, store, key, lazy_email_sender(settings, sessions, user_id) if alert else None
            ),
        )
        handlers["sync_garmin_health"] = _with_garmin_key(
            settings, lambda key, _user_id: sync_garmin_health(sessions, key)
        )
    if sessions is not None and settings is not None:
        # Registered always: Google Health can be turned on from the apps; the job checks at run time.
        handlers["sync_google_health"] = sync_google_health(sessions, store, settings)
    if settings is not None:
        handlers["backup"] = backup(settings, alert)
        handlers["move_files"] = move_files(settings)
        from zankup.notify import push_handler

        handlers["push"] = push_handler(settings)
        handlers["email"] = email_handler(settings)
    if settings is not None and sessions is not None:
        handlers["import_upload"] = import_upload(sessions, store, settings)
        handlers["export"] = export(sessions, store, settings)
    if settings is not None:
        from zankup.ai.summary import summary_handler
        from zankup.ai.weekly import weekly_handler, weekly_poll_handler

        # The model's client is built from the key in force when each job runs; without one the AI
        # jobs end quietly (phase 7: hidden without a key).
        handlers["ai_summary"] = _with_llm(settings, summary_handler)
        handlers["ai_weekly"] = _with_llm(settings, weekly_handler)
        handlers["ai_weekly_poll"] = _with_llm(settings, weekly_poll_handler)
    return handlers


def _with_garmin_key(settings: Settings, make: Callable[[str, int], Handler]) -> Handler:
    """A Garmin handler built with the key in force for this job's user (their own; for the
    admin, the instance's). Without a key the job ends: there is nothing to sync."""
    from zankup.instance_keys import effective_for

    def handle(session: Session, job: Job) -> None:
        key = effective_for(settings, session, job.user_id).garmin_personal_api_key
        if key is None:
            log.info("Garmin sync skipped: no key", extra={"job_id": job.id})
            return
        make(key.get_secret_value(), job.user_id)(session, job)

    return handle


_llms: dict[tuple[str, str, float], Any] = {}


def _with_llm(settings: Settings, make: Callable[[Any], Handler]) -> Handler:
    """An AI handler built with the client for the user's key in force (one client per key)."""
    from zankup.ai.client import build_llm
    from zankup.instance_keys import effective_for

    def handle(session: Session, job: Job) -> None:
        current = effective_for(settings, session, job.user_id)
        if current.anthropic_api_key is None:
            log.info("AI job skipped: no key", extra={"job_id": job.id, "kind": job.kind})
            return
        cache = (
            current.anthropic_api_key.get_secret_value(),
            current.ai_model,
            current.ai_monthly_budget_usd,
        )
        if cache not in _llms:
            _llms[cache] = build_llm(current)
        make(_llms[cache])(session, job)

    return handle


def import_upload(sessions: sessionmaker[Session], store: RawStore, settings: Settings) -> Handler:
    """Import an uploaded file or archive (OS-404, OS-406). Payload: import_id."""
    from zankup.api.transfers import remove_upload, uploaded_file
    from zankup.importer import run_import
    from zankup.photos import get_photo_store

    def handle(_: Session, job: Job) -> None:
        import_id = int(job.payload["import_id"])
        with sessions() as session:
            size = session.get_one(ImportRow, import_id).size
        try:
            with uploaded_file(settings, import_id, size) as path:
                run_import(sessions, store, get_photo_store(settings), import_id, path)
        except OSError as error:  # the upload could not be read: say so rather than leave it waiting
            log.exception("Upload unavailable", extra={"import_id": import_id})
            with sessions.begin() as session:
                row = session.get_one(ImportRow, import_id)
                row.status, row.finished_at = "error", datetime.now(UTC)
                row.error = f"The import stopped: {str(error)[:300]}"
        remove_upload(settings, import_id)

    return handle


def export(sessions: sessionmaker[Session], store: RawStore, settings: Settings) -> Handler:
    """Write a ZIP with all of a user's data (OS-411). Payload: export_id."""
    from zankup.api.transfers import export_dir
    from zankup.exporter import run_export
    from zankup.photos import get_photo_store

    def handle(_: Session, job: Job) -> None:
        photos, export_id = get_photo_store(settings), int(job.payload["export_id"])
        remote = objects.bucket(settings)
        if remote is None:
            run_export(sessions, store, photos, export_dir(settings), export_id)
            return
        with objects.scratch() as folder:
            run_export(sessions, store, photos, folder, export_id, keep=remote)

    return handle


def move_files(settings: Settings) -> Handler:
    """Copy to object storage what is only on the disk (OS-813)."""

    def handle(_: Session, job: Job) -> None:
        if objects.bucket(settings) is not None:
            objects.move(settings)

    return handle
