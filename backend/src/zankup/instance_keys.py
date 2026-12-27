"""The instance's configuration set from the apps: service keys and settings.

Keys (Garmin's Personal API key, Anthropic's, Resend's, the backups' S3 secret) are saved encrypted
(zankup.health.crypto); settings (the AI model and budget, the sync interval, alerts, backups, Google
Health; SETTINGS below) as JSON. Both used to live only in the environment. Now a value saved from
Settings wins over the environment's, which stays as the fallback. `effective` lays what was saved
over the settings, so the API, the worker and the scheduler read the same thing. It caches for a few
seconds; a write clears the cache in this process, and the others catch up within the TTL.

Only the admin sees or changes them, and only the admin's data is fetched with them. Everyone else has
their own Garmin, Anthropic and Resend keys (UserKey), used for their data only: `for_user` gives the
settings each person works with.

A key is never sent back: the apps see whether it is set, where from, and its last four characters.
"""

from __future__ import annotations

import threading
import time
from dataclasses import dataclass
from datetime import date
from typing import Annotated, Any, Literal

import httpx
from pydantic import SecretStr, TypeAdapter, ValidationError
from sqlalchemy import select
from sqlalchemy import update as sql_update
from sqlalchemy.orm import Session

from zankup.core.config import Settings
from zankup.db.models import (
    INSTANCE_KEYS,
    USER_KEYS,
    InstanceKey,
    InstanceSetting,
    Source,
    User,
    UserKey,
    UserSettings,
)
from zankup.health import crypto

KeyName = Literal["garmin", "anthropic", "resend", "backup_s3"]

# The key each saved key replaces in the settings.
KEY_FIELDS: dict[str, str] = {
    "garmin": "garmin_personal_api_key",
    "anthropic": "anthropic_api_key",
    "resend": "resend_api_key",
    "backup_s3": "backup_s3_secret_access_key",
}

# The settings that can be changed from the apps. Everything the server needs before anyone can sign in
# (the database, the JWT secret that encrypts the keys, passkeys, Google's OAuth app) stays in the
# environment.
SETTINGS: tuple[str, ...] = (
    "ai_model",
    "ai_monthly_budget_usd",
    "weekly_report_hour_utc",
    "sync_interval_minutes",
    "alert_email",
    "backup_hour_utc",
    "backup_keep_days",
    "backup_s3_endpoint",
    "backup_s3_bucket",
    "backup_s3_region",
    "backup_s3_access_key_id",
    "google_health_enabled",
)
# Those everyone has their own of (OS-805): the admin's are the instance's, anyone else's go with them.
COACH_SETTINGS: tuple[str, ...] = ("ai_model", "ai_monthly_budget_usd", "weekly_report_hour_utc")
TTL_S = 15.0


@dataclass(frozen=True)
class Stored:
    value: str
    last4: str
    expires_on: date | None


_lock = threading.Lock()
_cache: tuple[float, dict[str, Stored]] | None = None
_settings_cache: tuple[float, dict[str, Any]] | None = None
_user_cache: dict[int, tuple[float, dict[str, Stored]]] = {}


def _context(name: str) -> str:
    return f"instance_key:{name}"


def _user_context(user_id: int, name: str) -> str:
    return f"user_key:{user_id}:{name}"


def stored(session: Session, settings: Settings) -> dict[str, Stored]:
    """The keys saved from the apps, decrypted (cached for TTL_S). A key that no longer decrypts (the
    JWT secret changed) is left out, as if it had never been set."""
    global _cache
    with _lock:
        if _cache is not None and time.monotonic() - _cache[0] < TTL_S:
            return _cache[1]
    out: dict[str, Stored] = {}
    for row in session.scalars(select(InstanceKey)):
        value = crypto.decrypt(settings, row.secret, context=_context(row.name))
        if value:
            out[row.name] = Stored(value, row.last4, row.expires_on)
    with _lock:
        _cache = (time.monotonic(), out)
    return out


def stored_for(session: Session, settings: Settings, user: User) -> dict[str, Stored]:
    """The keys this person saved: the instance's for the admin, their own for anyone else (cached)."""
    if user.is_admin:
        return stored(session, settings)
    with _lock:
        cached = _user_cache.get(user.id)
        if cached is not None and time.monotonic() - cached[0] < TTL_S:
            return cached[1]
    out: dict[str, Stored] = {}
    for row in session.scalars(select(UserKey).where(UserKey.user_id == user.id)):
        value = crypto.decrypt(settings, row.secret, context=_user_context(user.id, row.name))
        if value:
            out[row.name] = Stored(value, row.last4, row.expires_on)
    with _lock:
        _user_cache[user.id] = (time.monotonic(), out)
    return out


def saved_settings(session: Session) -> dict[str, Any]:
    """The settings saved from the apps (cached for TTL_S)."""
    global _settings_cache
    with _lock:
        if _settings_cache is not None and time.monotonic() - _settings_cache[0] < TTL_S:
            return _settings_cache[1]
    out = {row.name: row.value for row in session.scalars(select(InstanceSetting)) if row.name in SETTINGS}
    with _lock:
        _settings_cache = (time.monotonic(), out)
    return out


def forget() -> None:
    """Drop the caches, after a key or a setting was saved or removed."""
    global _cache, _settings_cache
    with _lock:
        _cache = None
        _settings_cache = None
        _user_cache.clear()


def effective(settings: Settings, session: Session) -> Settings:
    """The settings with the keys and settings saved from the apps laid over the environment's."""
    keys = stored(session, settings)
    update: dict[str, object] = dict(saved_settings(session))
    for name, saved in keys.items():
        update[KEY_FIELDS[name]] = SecretStr(saved.value)
    if "garmin" in keys:
        update["garmin_key_expires_on"] = keys["garmin"].expires_on
    return settings.model_copy(update=update) if update else settings


def coach_settings(session: Session, user_id: int) -> dict[str, Any]:
    """The Coach's settings of someone who is not the admin: their own, or the built-in defaults. Never
    the instance's: the admin may have chosen a dearer model, and here it is this person who pays."""
    row = session.get(UserSettings, user_id)
    own = (row.coach if row else None) or {}
    return {name: own.get(name, Settings.model_fields[name].default) for name in COACH_SETTINGS}


def save_coach_settings(session: Session, user: User, changes: dict[str, Any]) -> None:
    """Save this person's Coach settings (None goes back to the default). ValueError if one is wrong."""
    from zankup.ai.client import PRICES

    if unknown := next((name for name in changes if name not in COACH_SETTINGS), None):
        raise ValueError(f"{unknown} is not one of the Coach's settings")
    if user.is_admin:
        save_settings(session, changes)
        return
    checked = {name: validate_setting(name, value) for name, value in changes.items() if value is not None}
    if checked.get("ai_model", next(iter(PRICES))) not in PRICES:
        raise ValueError("Unknown model")  # the budget could not tell what it costs
    row = session.get(UserSettings, user.id)
    if row is None:
        row = UserSettings(user_id=user.id)
        session.add(row)
    kept = {name: value for name, value in (row.coach or {}).items() if name not in changes}
    row.coach = {**kept, **checked} or None
    session.flush()


def for_user(settings: Settings, session: Session, user: User | None) -> Settings:
    """The effective settings as `user` may use them. The instance's service keys are the admin's own:
    Garmin's brings the admin's activities and Anthropic's spends their money. Anyone else works with the
    keys they saved themselves (OS-803), and a service they gave no key for is off. Their alerts go to
    their own address, from Resend's shared sender: the instance's belongs to the admin's account."""
    if user is not None and user.is_admin:
        return settings
    update: dict[str, object] = dict.fromkeys(KEY_FIELDS.values())
    update |= {"garmin_key_expires_on": None, "alert_email": None}
    if user is None:
        return settings.model_copy(update=update | {"google_health_enabled": False})
    update |= coach_settings(session, user.id)
    keys = stored_for(session, settings, user)
    for name, saved in keys.items():
        update[KEY_FIELDS[name]] = SecretStr(saved.value)
    if "garmin" in keys:
        update["garmin_key_expires_on"] = keys["garmin"].expires_on
    update["alert_email"] = user.email
    update["alert_from"] = Settings.model_fields["alert_from"].default
    return settings.model_copy(update=update)


def effective_for(settings: Settings, session: Session, user_id: int) -> Settings:
    """`effective`, as the user with that id may use it."""
    return for_user(effective(settings, session), session, session.get(User, user_id))


def validate_setting(name: str, value: Any) -> Any:
    """`value` checked and converted as the environment's would be (types, bounds); ValueError if not."""
    if name not in SETTINGS:
        raise ValueError(f"{name} cannot be set from the apps")
    field = Settings.model_fields[name]
    kind: Any = Annotated[field.annotation, *field.metadata] if field.metadata else field.annotation
    adapter: TypeAdapter[Any] = TypeAdapter(kind)
    try:
        checked = adapter.validate_python(value)
    except ValidationError as error:
        raise ValueError(error.errors()[0]["msg"]) from None
    if name == "alert_email" and checked is not None and "@" not in str(checked):
        raise ValueError("An e-mail address is needed")
    return checked.isoformat() if isinstance(checked, date) else checked


def save_settings(session: Session, changes: dict[str, Any]) -> None:
    """Save each setting (None removes it, so the environment's applies again). Values are validated."""
    checked = {name: validate_setting(name, value) for name, value in changes.items() if value is not None}
    for name, value in changes.items():
        row = session.get(InstanceSetting, name)
        if value is None:
            if row is not None:
                session.delete(row)
            continue
        row = row or InstanceSetting(name=name)
        row.value = checked[name]
        session.add(row)
    session.flush()
    forget()


def save(
    session: Session, settings: Settings, user: User, name: KeyName, value: str, expires_on: date | None
) -> None:
    """Save this person's key, encrypted: the instance's for the admin, their own for anyone else."""
    row: InstanceKey | UserKey
    if user.is_admin:
        assert name in INSTANCE_KEYS
        row = session.get(InstanceKey, name) or InstanceKey(name=name)
        context = _context(name)
    else:
        assert name in USER_KEYS
        row = session.get(UserKey, (user.id, name)) or UserKey(user_id=user.id, name=name)
        context = _user_context(user.id, name)
    row.secret = crypto.encrypt(settings, value, context=context)
    row.last4 = value[-4:]
    row.expires_on = expires_on
    session.add(row)
    _changed(session, user, name)


def remove(session: Session, user: User, name: KeyName) -> None:
    row = session.get(InstanceKey, name) if user.is_admin else session.get(UserKey, (user.id, name))
    if row is not None:
        session.delete(row)
    _changed(session, user, name)


def _changed(session: Session, user: User, name: KeyName) -> None:
    if name == "garmin":  # the cached token may be another account's: the next sync asks for a new one
        session.execute(
            sql_update(Source)
            .where(Source.user_id == user.id, Source.kind == "garmin")
            .values(access_token=None, token_expires_at=None)
        )
    session.flush()
    forget()


class InvalidKey(ValueError):
    pass


def check(name: KeyName, value: str, http: httpx.Client | None = None) -> None:
    """Try the key against its service before saving it; raise InvalidKey when it is refused."""
    if name in ("resend", "backup_s3"):
        return  # no call proves these alone: Resend's sending keys cannot list anything, S3 needs the rest
    http = http or httpx.Client(timeout=15)
    if name == "anthropic":
        response = http.get(
            "https://api.anthropic.com/v1/models",
            headers={"x-api-key": value, "anthropic-version": "2023-06-01"},
            params={"limit": 1},
        )
        if response.status_code in (401, 403):
            raise InvalidKey("Anthropic did not accept this key")
        response.raise_for_status()
        return
    from zankup.sync.garmin import GarminAuthError, GarminClient, MemoryTokenCache

    try:
        GarminClient(value, MemoryTokenCache(), http=http, sleep=lambda _: None).access_token(force=True)
    except GarminAuthError as error:
        raise InvalidKey("Garmin did not accept this key") from error
