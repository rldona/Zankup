"""Deleting someone's account with everything in it (OS-812).

The rows go first, in one transaction: every table that belongs to a person cascades from `users`. Their
files follow (originals, photos, exports and unfinished uploads). Only the account's number stays, in
`deleted_users`: with it the scheduler removes whatever a job that was still running wrote afterwards,
and the next backup removes their originals from the copies (zankup.backup). The database dumps already
made keep the account until they expire.

The admin's account cannot be deleted: the instance runs with it.
"""

from __future__ import annotations

import logging
import shutil

from sqlalchemy import delete, select, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from zankup import instance_keys
from zankup.core.config import Settings
from zankup.db.models import DeletedUser, ImportRow, Invitation, User

log = logging.getLogger("zankup.accounts")

LOCK_TIMEOUT_MS = 10_000


class AccountError(RuntimeError):
    pass


class AdminAccountError(AccountError):
    """The instance's own account."""


class AccountBusyError(AccountError):
    """Something is still writing this person's data."""


def purge_files(settings: Settings, user_id: int) -> bool:
    """Remove a deleted person's folders. Returns whether there was anything left."""
    found = False
    for name in ("raw", "photos", "exports"):
        folder = settings.data_dir / name / str(user_id)
        if folder.is_dir():
            found = True
            shutil.rmtree(folder, ignore_errors=True)
            if folder.exists():
                log.warning("Could not remove all files", extra={"user_id": user_id, "folder": name})
    return found


def deleted_ids(session: Session) -> list[int]:
    return list(session.scalars(select(DeletedUser.user_id).order_by(DeletedUser.user_id)))


def purge_deleted(session: Session, settings: Settings) -> None:
    """Remove what was left, or written since, of the accounts already deleted."""
    for user_id in deleted_ids(session):
        if purge_files(settings, user_id):
            log.info("Removed files of a deleted account", extra={"user_id": user_id})


def delete_account(session: Session, settings: Settings, user_id: int) -> None:
    """Delete a person's account and data, and commit. Raises AccountError if it cannot be done."""
    from zankup.api.transfers import upload_path
    from zankup.health import google

    try:
        session.execute(text(f"SET LOCAL lock_timeout = {LOCK_TIMEOUT_MS}"))
        user = session.scalar(
            select(User).where(User.id == user_id).with_for_update().execution_options(populate_existing=True)
        )
        if user is None:
            return
        if user.is_admin:
            raise AdminAccountError("The instance's own account cannot be deleted")
        google_token = google.stored_token(session, settings, user_id)
        uploads = list(session.scalars(select(ImportRow.id).where(ImportRow.user_id == user_id)))
        session.execute(delete(Invitation).where(Invitation.user_id == user_id))  # its note may name them
        session.execute(delete(User).where(User.id == user_id))
        session.add(DeletedUser(user_id=user_id))
        session.commit()
    except OperationalError as error:  # lock timeout or deadlock with a job
        session.rollback()
        raise AccountBusyError("The account's data is being updated") from error

    instance_keys.forget()
    if google_token:
        google.revoke(google_token)
    for import_id in uploads:
        upload_path(settings, import_id).unlink(missing_ok=True)
    purge_files(settings, user_id)
    log.info("Account deleted", extra={"user_id": user_id})
