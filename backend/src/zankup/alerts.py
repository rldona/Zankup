"""E-mail alerts (OS-114, OS-806), sent with Resend: each person's with their own key, to their own
address and in their language. Without a key and an address they are only logged, and what they say
arrives as notifications alone.

- The Garmin sync failed three times in a row, and it works again after that. A streak sends a single
  alert however long it lasts, so an outage over a weekend is one e-mail, not one every 15 minutes.
- Garmin's key is about to expire, and Monday's report from the Coach. These two are `email` jobs, so
  they are retried when Resend does not answer, and they follow the same switches as the notifications.
"""

from __future__ import annotations

import logging
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from zankup.core.config import Settings
from zankup.db.models import Job, SyncRun, WeeklyReport
from zankup.jobs.queue import enqueue

log = logging.getLogger("zankup.alerts")

RESEND_URL = "https://api.resend.com/emails"
FAILURES_BEFORE_ALERT = 3

Sender = Callable[[str, str], None]  # (subject, text)

TEXTS: dict[str, dict[str, tuple[str, str]]] = {
    "en": {
        "sync_error": (
            "Zankup: the Garmin sync has failed {count} times in a row",
            "The last three Garmin syncs failed. New activities are not arriving.\n\n"
            "Latest error ({when} UTC):\n{error}\n\n"
            "Zankup keeps trying on schedule and will e-mail you when it works again. If the error "
            "mentions the API key, create a new one in Garmin Connect and save it in Settings.",
        ),
        "sync_ok": (
            "Zankup: the Garmin sync works again",
            "The Garmin sync worked again after {count} failed attempts. New activities found: {new}.",
        ),
        "garmin_key": (
            "Zankup: your Garmin key expires soon",
            "Your Garmin Personal API key expires on {date}. After that, new activities will not arrive.\n\n"
            "Create a new one in Garmin Connect and save it in Settings:\n{origin}/settings/account",
        ),
        "weekly": ("Your weekly report: {headline}", "{body}\n\nIn Zankup: {origin}/coach"),
    },
    "es": {
        "sync_error": (
            "Zankup: la sincronización con Garmin ha fallado {count} veces seguidas",
            "Las tres últimas sincronizaciones con Garmin han fallado. No llegan actividades nuevas.\n\n"
            "Último error ({when} UTC):\n{error}\n\n"
            "Zankup lo sigue intentando y te escribirá cuando vuelva a funcionar. Si el error menciona "
            "la clave (API key), crea una nueva en Garmin Connect y guárdala en Ajustes.",
        ),
        "sync_ok": (
            "Zankup: la sincronización con Garmin vuelve a funcionar",
            "La sincronización con Garmin vuelve a funcionar tras {count} intentos fallidos. "
            "Actividades nuevas encontradas: {new}.",
        ),
        "garmin_key": (
            "Zankup: tu clave de Garmin caduca pronto",
            "Tu clave personal de Garmin caduca el {date}. Después dejarán de llegar actividades nuevas."
            "\n\nCrea una nueva en Garmin Connect y guárdala en Ajustes:\n{origin}/settings/account",
        ),
        "weekly": ("Tu informe semanal: {headline}", "{body}\n\nEn Zankup: {origin}/coach"),
    },
}


def compose(kind: str, language: str, **values: Any) -> tuple[str, str]:
    subject, text = TEXTS.get(language, TEXTS["en"])[kind]
    return " ".join(subject.format(**values).split()), text.format(**values)


@dataclass(frozen=True)
class Email:
    api_key: str
    sender: str
    to: str

    def send(self, subject: str, text: str) -> None:
        response = httpx.post(
            RESEND_URL,
            headers={"Authorization": f"Bearer {self.api_key}"},
            json={"from": self.sender, "to": [self.to], "subject": subject, "text": text},
            timeout=10,
        )
        response.raise_for_status()


def send_email(settings: Settings, to: str, subject: str, text: str) -> bool:
    """One e-mail to any address of the instance's user (password recovery). False when e-mail is not
    configured or Resend refuses it; the caller decides whether that matters."""
    if settings.resend_api_key is None:
        log.warning("E-mail not sent: RESEND_API_KEY is not set", extra={"subject": subject})
        return False
    try:
        Email(settings.resend_api_key.get_secret_value(), settings.alert_from, to).send(subject, text)
    except httpx.HTTPError as error:
        log.warning("E-mail not sent", extra={"subject": subject, "error": str(error)[:200]})
        return False
    return True


def email_sender(settings: Settings) -> Sender | None:
    if settings.resend_api_key is None or not settings.alert_email:
        return None
    return Email(settings.resend_api_key.get_secret_value(), settings.alert_from, settings.alert_email).send


def lazy_email_sender(
    settings: Settings, sessions: sessionmaker[Session], user_id: int | None = None
) -> Sender:
    """An alert sender for long-lived processes (the worker): Resend's key and the alert address are
    read when each alert goes out, so values saved from the apps apply without a restart.
    With `user_id`, they are that person's; without it, the instance's (the backups')."""
    from zankup.instance_keys import effective, effective_for

    def send(subject: str, text: str) -> None:
        with sessions() as session:
            current = (
                effective(settings, session) if user_id is None else effective_for(settings, session, user_id)
            )
        sender = email_sender(current)
        if sender is None:
            log.info("Alert not sent: e-mail is not configured", extra={"subject": subject})
            return
        sender(subject, text)

    return send


# --- alerts sent by a job (OS-806) ------------------------------------------------------------------


def queue_email(session: Session, user_id: int, kind: str, data: dict[str, Any], key: str) -> bool:
    """Queue an e-mail (`garmin_key` or `weekly`) if this person wants that kind of alert. Whether they
    have a key to send it with is read when it goes out."""
    from zankup.notify import preferences

    if not preferences(session, user_id).get(kind, False):
        return False
    queued = enqueue(
        session,
        "email",
        user_id=user_id,
        payload={"kind": kind, "data": data},
        dedupe_key=f"email:{user_id}:{key}",
        max_attempts=3,
    )
    return queued is not None


def _weekly_body(report: WeeklyReport) -> str:
    parts = [report.summary, report.recommendation, "\n".join(f"- {h}" for h in report.highlights or [])]
    return "\n\n".join(part for part in parts if part)


def email_handler(settings: Settings) -> Callable[[Session, Job], None]:
    """The `email` job. Raises when Resend does not take it, so that the job is retried."""
    from zankup.api.oauth import app_origin
    from zankup.instance_keys import effective_for
    from zankup.notify import language_of

    def handle(session: Session, job: Job) -> None:
        kind, data = str(job.payload["kind"]), dict(job.payload.get("data") or {})
        sender = email_sender(effective_for(settings, session, job.user_id))
        if sender is None:
            log.info("Alert not sent: e-mail is not configured", extra={"job_id": job.id, "kind": kind})
            return
        language = language_of(session, job.user_id)
        values: dict[str, Any] = {"origin": app_origin(settings)}
        if kind == "weekly":
            report = session.get(WeeklyReport, int(data["report_id"]))
            if report is None or report.user_id != job.user_id or report.status != "done":
                return
            language = report.language
            values |= {"headline": report.headline, "body": _weekly_body(report)}
        else:
            values |= data
        sender(*compose(kind, language, **values))

    return handle


# --- the Garmin sync (OS-114) -----------------------------------------------------------------------


def _finished(session: Session, user_id: int, limit: int) -> list[SyncRun]:
    return list(
        session.scalars(
            select(SyncRun)
            .where(SyncRun.user_id == user_id, SyncRun.status.in_(("success", "error")))
            .order_by(SyncRun.finished_at.desc(), SyncRun.id.desc())
            .limit(limit)
        )
    )


def sync_alert(session: Session, user_id: int) -> tuple[str, str] | None:
    """The alert the latest finished run calls for, if any: (subject, text)."""
    from zankup.notify import language_of

    runs = _finished(session, user_id, FAILURES_BEFORE_ALERT + 1)
    if not runs:
        return None
    streak = 0
    for run in runs:
        if run.status != "error":
            break
        streak += 1
    if streak == FAILURES_BEFORE_ALERT:  # exactly at the third failure: once per streak
        latest = runs[0]
        return compose(
            "sync_error",
            language_of(session, user_id),
            count=FAILURES_BEFORE_ALERT,
            when=f"{latest.finished_at:%Y-%m-%d %H:%M}",
            error=latest.error or "?",
        )
    if runs[0].status == "success" and len(runs) > 1:
        failed_before = _failed_streak_before(session, user_id, runs[0])
        if failed_before >= FAILURES_BEFORE_ALERT:
            return compose(
                "sync_ok", language_of(session, user_id), count=failed_before, new=runs[0].new_count
            )
    return None


def _failed_streak_before(session: Session, user_id: int, success: SyncRun) -> int:
    earlier = session.scalars(
        select(SyncRun.status)
        .where(
            SyncRun.user_id == user_id,
            SyncRun.status.in_(("success", "error")),
            SyncRun.id != success.id,
            SyncRun.finished_at <= success.finished_at,
        )
        .order_by(SyncRun.finished_at.desc(), SyncRun.id.desc())
        .limit(1000)
    )
    streak = 0
    for status in earlier:
        if status != "error":
            break
        streak += 1
    return streak


def notify_sync_outcome(session: Session, user_id: int, send: Sender | None) -> None:
    """Send the alert the latest run calls for. Never raises: an alert must not break a sync."""
    try:
        alert = sync_alert(session, user_id)
        if alert is None:
            return
        log.warning("Sync alert", extra={"subject": alert[0]})
        if send is not None:
            try:
                send(*alert)
            except Exception:  # a wrong Resend key must not cost them the notification too
                log.exception("Could not e-mail the sync alert")
        latest = _finished(session, user_id, 1)
        if latest and latest[0].status == "error":  # the failure streak, not the recovery
            from zankup.notify import notify

            notify(session, user_id, "sync_error", {"error": (latest[0].error or "")[:200]},
                   key=f"sync_error:{latest[0].id}")  # fmt: skip
    except Exception:
        log.exception("Could not send the sync alert")
