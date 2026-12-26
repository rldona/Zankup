"""Sign-up by invitation (OS-804): the admin creates a link, and whoever has it opens one account.

- The link is `<origin>/invite#<token>`: 32 random bytes, valid for 7 days and for a single account.
  Only the token's SHA-256 is stored, and it travels after the `#`, which browsers never send, so it
  stays out of the servers' logs. From there on it goes in request bodies.
- Three ways to open the account: e-mail and password with a code from an authenticator app (as the
  admin's), a passkey, or Google. Until the last step nothing but the invitation changes: what was typed
  waits in `Invitation.pending`, so an unfinished sign-up leaves no account and takes no address.
- The address is checked with a 6-digit code by e-mail, sent with the instance's own Resend. When the
  instance cannot send e-mail the step is skipped: the admin chose who gets the link. Google's
  addresses come already verified.

Nobody else can sign up: without an invitation every route here answers 410.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import logging
import secrets
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

import segno
from fastapi import APIRouter, HTTPException, Request, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from zankup.admin import MIN_PASSWORD
from zankup.alerts import send_email
from zankup.api.routing import admin_router
from zankup.auth.deps import AppSettings, DbSession
from zankup.auth.google import begin_flow, public_origin, take_profile
from zankup.auth.passkeys import Options, creation_options, verified_passkey
from zankup.auth.rate_limit import limiter
from zankup.auth.recovery import new_recovery_codes
from zankup.auth.routes import Me, start_session
from zankup.auth.security import (
    decrypt_totp_secret,
    encrypt_totp_secret,
    hash_password,
    new_totp_secret,
    totp_uri,
    verify_totp,
)
from zankup.auth.setup import pwned_count
from zankup.db.models import Invitation, User, UserSettings

log = logging.getLogger("zankup.signup")

router = APIRouter(prefix="/api/signup", tags=["auth"])
invitations_router = admin_router(prefix="/api/invitations", tags=["auth"])

INVITATION_TTL = timedelta(days=7)
PENDING_TTL = timedelta(minutes=30)
GONE = "This invitation is not valid: it expired, was used or was withdrawn. Ask for a new one"
TAKEN = "There is already an account with this e-mail"

EMAILS = {
    "en": (
        "Zankup: {code} is your code",
        "Your code to create your Zankup account is {code}. It is valid for 30 minutes.\n\n"
        "If you are not creating an account, ignore this e-mail.",
    ),
    "es": (
        "Zankup: tu código es {code}",
        "Tu código para crear tu cuenta de Zankup es {code}. Vale durante 30 minutos.\n\n"
        "Si no estás creando una cuenta, ignora este correo.",
    ),
}


def _digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


# --- the admin's side ------------------------------------------------------------------------------


class InvitationOut(BaseModel):
    id: int
    note: str | None = Field(description="Who it is for, in the admin's words")
    created_at: datetime
    expires_at: datetime
    status: Literal["pending", "used", "expired"]
    account: str | None = Field(description="The e-mail of the account opened with it, if any")


class InvitationIn(BaseModel):
    note: str | None = Field(default=None, max_length=120)


class InvitationCreated(BaseModel):
    invitation: InvitationOut
    url: str = Field(description="The link to send: shown only this once")


def _out(row: Invitation, email: str | None = None) -> InvitationOut:
    state: Literal["pending", "used", "expired"] = "pending"
    if row.used_at is not None:
        state = "used"
    elif row.expires_at <= datetime.now(UTC):
        state = "expired"
    return InvitationOut(
        id=row.id,
        note=row.note,
        created_at=row.created_at,
        expires_at=row.expires_at,
        status=state,
        account=email,
    )


@invitations_router.get("", operation_id="listInvitations")
def list_invitations(db: DbSession) -> list[InvitationOut]:
    rows = db.execute(
        select(Invitation, User.email)
        .outerjoin(User, User.id == Invitation.user_id)
        .order_by(Invitation.created_at.desc(), Invitation.id.desc())
    )
    return [_out(row, email) for row, email in rows]


@invitations_router.post("", status_code=status.HTTP_201_CREATED, operation_id="createInvitation")
def create_invitation(body: InvitationIn, db: DbSession, settings: AppSettings) -> InvitationCreated:
    """A new link, for one account and 7 days. It cannot be shown again: make another if it is lost."""
    token = secrets.token_urlsafe(32)
    now = datetime.now(UTC)
    row = Invitation(
        token_hash=_digest(token),
        note=(body.note or "").strip() or None,
        created_at=now,
        expires_at=now + INVITATION_TTL,
    )
    db.add(row)
    db.commit()
    return InvitationCreated(invitation=_out(row), url=f"{public_origin(settings)}/invite#{token}")


@invitations_router.delete(
    "/{invitation_id}", status_code=status.HTTP_204_NO_CONTENT, operation_id="deleteInvitation"
)
def delete_invitation(invitation_id: int, db: DbSession) -> None:
    """Withdraw an invitation: its link stops working. An account already opened with it stays."""
    row = db.get(Invitation, invitation_id)
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Invitation not found")
    db.delete(row)
    db.commit()


# --- the invited person's side ---------------------------------------------------------------------


class InviteToken(BaseModel):
    token: str = Field(max_length=128, description="What follows the # in the link")


class InviteInfo(BaseModel):
    expires_at: datetime
    google: bool = Field(description="This instance offers signing up with Google")


class PersonIn(InviteToken):
    display_name: str = Field(min_length=1, max_length=120)
    email: str = Field(max_length=320)
    accept: bool = Field(description="Accepts how the data is handled")
    language: Literal["en", "es"] = "en"


class PasswordSignUp(PersonIn):
    password: str = Field(max_length=1024)


class PasswordStarted(BaseModel):
    email_code: bool = Field(description="A code was sent to the address, to give with the last step")
    secret: str = Field(description="Key to type into the authenticator app")
    uri: str = Field(description="otpauth:// link with the same key")
    qr_svg: str = Field(description="The link as a QR code (SVG)")


class PasskeyStarted(Options):
    email_code: bool = Field(description="A code was sent to the address, to give with the last step")


class SignUpConfirm(InviteToken):
    email_code: str = Field(default="", max_length=8)
    totp_code: str = Field(default="", max_length=8, description="With a password")
    credential: dict[str, Any] | None = Field(default=None, description="With a passkey")
    device_name: str = Field(default="Browser", max_length=120)


class SignUpDone(BaseModel):
    me: Me
    recovery_codes: list[str] = Field(description="With a password; empty with a passkey")


class GoogleSignUp(InviteToken):
    accept: bool
    language: Literal["en", "es"] = "en"


class GoogleRedirect(BaseModel):
    url: str = Field(description="Google's page, to go to")


def _gone() -> HTTPException:
    return HTTPException(status.HTTP_410_GONE, GONE)


def _wait(*keys: str) -> None:
    if wait := limiter.retry_after(*keys):
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS, "Too many attempts", {"Retry-After": str(wait)}
        )


def _usable(row: Invitation | None) -> bool:
    return row is not None and row.used_at is None and row.expires_at > datetime.now(UTC)


def _invitation(db: Session, request: Request, token: str) -> Invitation:
    """The invitation this token opens, locked until the transaction ends so it is used only once."""
    key = f"invite:{request.client.host if request.client else 'unknown'}"
    _wait(key)
    row = db.scalar(select(Invitation).where(Invitation.token_hash == _digest(token)).with_for_update())
    if row is None or not _usable(row):
        limiter.failure(key)
        raise _gone()
    return row


def _accepted(accept: bool) -> None:
    if not accept:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "Accept how your data is handled to continue"
        )


def _person(db: Session, body: PersonIn) -> dict[str, Any]:
    """The name and address, checked, as they wait in the invitation."""
    _accepted(body.accept)
    email, name = body.email.strip().lower(), body.display_name.strip()
    if "@" not in email or "." not in email.rsplit("@", 1)[-1]:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Enter a valid e-mail")
    if not name:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Enter your name")
    if db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, TAKEN)
    return {
        "email": email,
        "name": name,
        "language": body.language,
        "until": (datetime.now(UTC) + PENDING_TTL).isoformat(),
    }


def _send_code(settings: AppSettings, row: Invitation, pending: dict[str, Any]) -> bool:
    """E-mail a code for the address, when this instance can. Its digest waits with the rest."""
    if settings.resend_api_key is None:
        return False
    key = f"invite-mail:{row.id}"
    _wait(key)
    limiter.failure(key)  # every message counts: a link must not be a way to send mail to strangers
    code = f"{secrets.randbelow(10**6):06d}"
    subject, text = EMAILS[pending["language"]]
    if not send_email(settings, pending["email"], subject.format(code=code), text.format(code=code)):
        log.warning("Sign-up without checking the address: the e-mail could not be sent")
        return False
    pending["email_code"] = _digest(f"{row.id}:{code}")
    return True


@router.post("/check", operation_id="checkInvitation")
def check(body: InviteToken, request: Request, db: DbSession, settings: AppSettings) -> InviteInfo:
    """Whether the link still works, before asking for anything."""
    row = _invitation(db, request, body.token)
    return InviteInfo(
        expires_at=row.expires_at, google=bool(settings.google_client_id and settings.google_client_secret)
    )


@router.post("/password", operation_id="signUpPassword")
def with_password(
    body: PasswordSignUp, request: Request, db: DbSession, settings: AppSettings
) -> PasswordStarted:
    """Step 1 with a password. Returns the authenticator app's key; `/confirm` finishes."""
    row = _invitation(db, request, body.token)
    pending = _person(db, body)
    if len(body.password) < MIN_PASSWORD:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            f"The password must have at least {MIN_PASSWORD} characters",
        )
    if (pwned_count(body.password) or 0) > 0:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "This password appears in known data breaches: choose another one",
        )
    secret = new_totp_secret()
    pending |= {
        "password_hash": hash_password(body.password),
        "totp": encrypt_totp_secret(secret, _jwt_secret(settings)),
    }
    sent = _send_code(settings, row, pending)
    row.pending = pending
    db.commit()
    uri = totp_uri(secret, pending["email"])
    return PasswordStarted(
        email_code=sent,
        secret=secret,
        uri=uri,
        qr_svg=segno.make(uri, error="m").svg_inline(scale=5, border=2, dark="#000", light="#fff"),
    )


@router.post("/passkey", operation_id="signUpPasskey")
def with_passkey(body: PersonIn, request: Request, db: DbSession, settings: AppSettings) -> PasskeyStarted:
    """Step 1 with a passkey: options for navigator.credentials.create(); `/confirm` finishes."""
    row = _invitation(db, request, body.token)
    pending = _person(db, body)
    challenge = secrets.token_bytes(32)
    pending["challenge"] = base64.b64encode(challenge).decode()
    sent = _send_code(settings, row, pending)
    row.pending = pending
    db.commit()
    options = creation_options(
        settings,
        handle=secrets.token_bytes(32),
        email=pending["email"],
        name=pending["name"],
        challenge=challenge,
    )
    return PasskeyStarted(options=options.options, email_code=sent)


@router.post("/confirm", operation_id="signUpConfirm")
def confirm(
    body: SignUpConfirm, request: Request, response: Response, db: DbSession, settings: AppSettings
) -> SignUpDone:
    """The last step: the e-mailed code if there was one, and the app's code or the new passkey. Opens
    the account, uses the invitation up and signs the browser in."""
    row = _invitation(db, request, body.token)
    key = f"invite-code:{row.id}"
    _wait(key)
    pending = row.pending
    if not pending or datetime.fromisoformat(pending["until"]) <= datetime.now(UTC):
        raise HTTPException(status.HTTP_409_CONFLICT, "That took too long: fill in your details again")
    expected = pending.get("email_code")
    if expected and not hmac.compare_digest(expected, _digest(f"{row.id}:{body.email_code.strip()}")):
        limiter.failure(key)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "The code from the e-mail does not match")

    user = User(email=pending["email"], display_name=pending["name"])
    if "challenge" in pending:
        if body.credential is None:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "The passkey is missing")
        passkey = verified_passkey(db, settings, body.credential, base64.b64decode(pending["challenge"]))
    else:
        passkey = None
        secret = decrypt_totp_secret(pending["totp"], _jwt_secret(settings))
        counter = verify_totp(secret, body.totp_code, None)
        if counter is None:
            limiter.failure(key)
            raise HTTPException(
                status.HTTP_401_UNAUTHORIZED,
                "That code does not match: check the app's clock and try the next one",
            )
        user.password_hash, user.totp_secret_enc = pending["password_hash"], pending["totp"]
        user.totp_enabled_at, user.totp_last_counter = datetime.now(UTC), counter
    _open_account(db, row, user, pending["language"])
    codes = []
    if passkey is not None:
        passkey.user_id = user.id
        db.add(passkey)
    else:
        codes = new_recovery_codes(db, user)
    limiter.success(key)
    me = start_session(db, user, response, settings, web=True, remember=False, device_name=body.device_name)
    assert isinstance(me, Me)
    return SignUpDone(me=me, recovery_codes=codes)


@router.post("/google", operation_id="signUpGoogle")
def with_google(
    body: GoogleSignUp, request: Request, response: Response, db: DbSession, settings: AppSettings
) -> GoogleRedirect:
    """Off to Google to open the account with its address. Google's callback finishes."""
    _accepted(body.accept)
    row = _invitation(db, request, body.token)
    url = begin_flow(
        response, settings, mode="signup", next="/invite?done=1", invitation=row.id, language=body.language
    )
    return GoogleRedirect(url=url)


def finish_with_google(
    db: Session, invitation_id: int, claims: dict[str, Any], language: str
) -> User | Literal["gone", "taken"]:
    """The account for a verified Google identity, opened with that invitation; or why not."""
    row = db.scalar(select(Invitation).where(Invitation.id == invitation_id).with_for_update())
    if row is None or not _usable(row):
        return "gone"
    email, sub = str(claims["email"]).strip().lower(), str(claims["sub"])
    # An address already here is never linked on its own: its owner does that from their profile.
    if db.scalar(select(User.id).where((User.email == email) | (User.google_sub == sub))):
        return "taken"
    user = User(email=email, google_sub=sub)
    take_profile(user, claims)
    try:
        _open_account(db, row, user, language)
    except HTTPException:
        return "taken"
    return user


def _open_account(db: Session, row: Invitation, user: User, language: str) -> None:
    """Create the user and use the invitation up, in one transaction (the caller commits)."""
    db.add(user)
    try:
        db.flush()
    except IntegrityError:  # someone took the address a moment ago
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, TAKEN) from None
    db.add(UserSettings(user_id=user.id, language=language))
    row.used_at, row.user_id, row.pending = datetime.now(UTC), user.id, None
    db.flush()
    log.info("Account opened by invitation", extra={"user_id": user.id, "invitation_id": row.id})


def _jwt_secret(settings: AppSettings) -> str | None:
    return settings.jwt_secret.get_secret_value() if settings.jwt_secret else None
