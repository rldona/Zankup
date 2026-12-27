"""Deleting your own account (OS-812), confirmed with its e-mail address and proof that it is you."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, Response, status
from pydantic import BaseModel, Field

from zankup.accounts import AccountBusyError, delete_account
from zankup.api.routing import protected_router
from zankup.auth.deps import SESSION_COOKIE, AppSettings, CurrentDevice, CurrentUser, DbSession
from zankup.auth.rate_limit import limiter
from zankup.auth.security import verify_password

router = protected_router(prefix="/api/account", tags=["account"])

RECENT = timedelta(minutes=15)


class DeleteAccount(BaseModel):
    email: str = Field(max_length=320, description="The account's address, typed to confirm")
    password: str | None = Field(
        default=None,
        max_length=1024,
        description="Required if the account has one; otherwise the session must be recent",
    )


@router.post("/delete", status_code=status.HTTP_204_NO_CONTENT, operation_id="deleteAccount")
def delete_own_account(
    body: DeleteAccount,
    device: CurrentDevice,
    user: CurrentUser,
    response: Response,
    db: DbSession,
    settings: AppSettings,
) -> None:
    """Delete the account and everything in it, for good. 400: wrong password; 403: the admin's account,
    or a session that is not recent (sign in again); 409: its data is being updated, try in a moment."""
    if user.is_admin:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "The instance's own account cannot be deleted")
    if body.email.strip().lower() != user.email.lower():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "That is not this account's address")
    if user.password_hash is not None:
        key = f"delete-account:{user.id}"
        if wait := limiter.retry_after(key):
            raise HTTPException(
                status.HTTP_429_TOO_MANY_REQUESTS, "Too many attempts", {"Retry-After": str(wait)}
            )
        if not verify_password(user.password_hash, body.password or ""):
            limiter.failure(key)
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Wrong password")  # 401 is a lost session
        limiter.success(key)
    elif datetime.now(UTC) - device.created_at > RECENT:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Sign in again to delete the account")
    try:
        delete_account(db, settings, user.id)
    except AccountBusyError:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "The account's data is being updated, try again in a moment"
        ) from None
    response.delete_cookie(SESSION_COOKIE, path="/api")
