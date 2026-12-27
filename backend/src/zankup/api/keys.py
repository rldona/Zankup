"""Each person's service keys (Garmin's Personal API key, Anthropic's, Resend's; /api/keys) and the
instance's settings (/api/instance), from Settings instead of the environment.

GET says, for each, whether it is set, where from (`app` or `env`), its last four characters and, for
Garmin, when it expires. PUT tries the key against its service and saves it encrypted; DELETE removes
the saved one (the environment's, if any, takes over again). A key is never sent back.

Keys are the signed-in user's own (OS-803). The admin's are the instance's, with the environment's as
the fallback and the backups' S3 secret on top; the settings are the admin's alone (OS-802), and anyone
else gets a 403.
"""

from __future__ import annotations

from datetime import date
from pathlib import Path
from typing import Annotated, Any, Literal

from fastapi import Depends, HTTPException, status
from pydantic import BaseModel, Field

from zankup import instance_keys, objects, usage
from zankup.api.routing import admin_router, protected_router
from zankup.auth.deps import CurrentUser, DbSession
from zankup.core.config import Settings, get_settings
from zankup.db.models import USER_KEYS, User, UserSettings

router = protected_router(prefix="/api/keys", tags=["keys"])
instance_router = admin_router(prefix="/api/instance", tags=["keys"])

KeyName = Literal["garmin", "anthropic", "resend", "backup_s3"]
# The environment's settings, not the effective ones: this is where the two are told apart.
BaseSettings = Annotated[Settings, Depends(get_settings)]


class KeyStatus(BaseModel):
    name: KeyName
    configured: bool
    source: Literal["app", "env"] | None = Field(description="Saved from the apps, or the environment's")
    last4: str | None = Field(description="The key's last characters, to recognise it")
    expires_on: date | None = None


class KeyIn(BaseModel):
    value: str = Field(min_length=8, max_length=500)
    expires_on: date | None = Field(None, description="Garmin only: when the key stops working")


def _allowed(user: User, name: KeyName) -> None:
    if not user.is_admin and name not in USER_KEYS:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the instance's admin can do this")


def _env(settings: Settings, user: User, name: KeyName) -> str | None:
    if not user.is_admin:
        return None  # the environment's keys are the admin's
    secret = getattr(settings, instance_keys.KEY_FIELDS[name])
    return secret.get_secret_value() if secret else None


def _status(db: DbSession, base: Settings, user: User, name: KeyName) -> KeyStatus:
    saved = instance_keys.stored_for(db, base, user).get(name)
    if saved is not None:
        return KeyStatus(
            name=name, configured=True, source="app", last4=saved.last4, expires_on=saved.expires_on
        )
    env = _env(base, user, name)
    return KeyStatus(
        name=name,
        configured=env is not None,
        source="env" if env else None,
        last4=env[-4:] if env else None,
        expires_on=base.garmin_key_expires_on if name == "garmin" and env else None,
    )


def key_configured(db: DbSession, base: Settings, user: User, name: KeyName) -> bool:
    return _status(db, base, user, name).configured


@router.get("", operation_id="listKeys")
def list_keys(db: DbSession, user: CurrentUser, base: BaseSettings) -> list[KeyStatus]:
    """Your service keys: set or not, where from, and their last characters."""
    names: tuple[KeyName, ...] = ("garmin", "anthropic", "resend")
    if user.is_admin:
        names += ("backup_s3",)
    return [_status(db, base, user, name) for name in names]


@router.put("/{name}", operation_id="saveKey")
def save_key(name: KeyName, body: KeyIn, db: DbSession, user: CurrentUser, base: BaseSettings) -> KeyStatus:
    """Try the key against its service and save it encrypted. A refused key answers 422."""
    _allowed(user, name)
    value = body.value.strip()
    try:
        instance_keys.check(name, value)
    except instance_keys.InvalidKey as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(error)) from None
    instance_keys.save(db, base, user, name, value, body.expires_on if name == "garmin" else None)
    db.commit()
    return _status(db, base, user, name)


@router.delete("/{name}", operation_id="deleteKey")
def delete_key(name: KeyName, db: DbSession, user: CurrentUser, base: BaseSettings) -> KeyStatus:
    """Remove the key saved from the apps; the environment's, if any, is used again."""
    _allowed(user, name)
    instance_keys.remove(db, user, name)
    db.commit()
    return _status(db, base, user, name)


# --- settings --------------------------------------------------------------------------------------


class SettingOut(BaseModel):
    name: str
    value: Any = Field(description="The value in force")
    source: Literal["app", "env", "default"] = Field(
        description="Saved from the apps, the environment's, or the built-in default"
    )


class ModelOut(BaseModel):
    id: str
    input_usd: float = Field(description="USD per million input tokens")
    output_usd: float = Field(description="USD per million output tokens")


class InstanceOut(BaseModel):
    settings: list[SettingOut]
    models: list[ModelOut] = Field(description="The AI models the budget knows the price of")


def _models() -> list[ModelOut]:
    from zankup.ai.client import PRICES

    return [ModelOut(id=m, input_usd=i, output_usd=o) for m, (i, o) in PRICES.items()]


def coach_out(db: DbSession, base: Settings, user: User) -> InstanceOut:
    """The Coach's settings this person can change (OS-805): the instance's for the admin."""
    if user.is_admin:
        everything = _instance(db, base)
        own = [s for s in everything.settings if s.name in instance_keys.COACH_SETTINGS]
        return InstanceOut(settings=own, models=everything.models)
    row = db.get(UserSettings, user.id)
    saved = (row.coach if row else None) or {}
    return InstanceOut(
        settings=[
            SettingOut(name=name, value=value, source="app" if name in saved else "default")
            for name, value in instance_keys.coach_settings(db, user.id).items()
        ],
        models=_models(),
    )


def _instance(db: DbSession, base: Settings) -> InstanceOut:
    saved = instance_keys.saved_settings(db)
    current = instance_keys.effective(base, db)
    out = []
    for name in instance_keys.SETTINGS:
        value = getattr(current, name)
        source: Literal["app", "env", "default"] = (
            "app" if name in saved else "env" if name in base.model_fields_set else "default"
        )
        out.append(
            SettingOut(name=name, value=str(value) if isinstance(value, Path) else value, source=source)
        )
    return InstanceOut(settings=out, models=_models())


@instance_router.get("", operation_id="getInstance")
def get_instance(db: DbSession, user: CurrentUser, base: BaseSettings) -> InstanceOut:
    """The settings the apps can change, each with its value in force and where it comes from."""
    return _instance(db, base)


@instance_router.patch("", operation_id="updateInstance")
def update_instance(
    changes: dict[str, Any], db: DbSession, user: CurrentUser, base: BaseSettings
) -> InstanceOut:
    """Change some settings; null for one removes the value saved here, so the environment's (or the
    default) applies again. A value the environment would refuse answers 422."""
    try:
        instance_keys.save_settings(db, changes)
    except ValueError as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(error)) from None
    db.commit()
    return _instance(db, base)


# Past 2 GB a size does not fit the 32-bit integer the Android client would generate.
Bytes = Annotated[int, Field(json_schema_extra={"format": "int64"})]


class PersonStorage(BaseModel):
    user_id: int
    email: str
    display_name: str | None
    is_admin: bool
    activities: int
    originals: Bytes = Field(description="Bytes of original activity files")
    photos: Bytes = Field(description="Bytes of photos")
    series: Bytes = Field(description="Bytes of the activities' series, in the database")
    temporary: Bytes = Field(description="Bytes of exports and unfinished uploads, removed by themselves")
    total: Bytes


class StorageOut(BaseModel):
    people: list[PersonStorage] = Field(description="The largest first")
    database: Bytes = Field(description="Bytes of the whole database")
    disk_free: Bytes | None = Field(description="Null when the files are in object storage")
    disk_total: Bytes | None
    to_move: int | None = Field(
        description="Files still only on the disk; null when there is no object storage"
    )


@instance_router.get("/storage", operation_id="getInstanceStorage")
def get_storage(db: DbSession, base: BaseSettings) -> StorageOut:
    """How much room each person's data takes (OS-811): sizes only, never what the data is."""
    remote = objects.bucket(base) is not None
    free, total = (None, None) if remote else usage.disk(base)
    return StorageOut(
        people=[
            PersonStorage(
                user_id=u.user.id,
                email=u.user.email,
                display_name=u.user.display_name,
                is_admin=u.user.is_admin,
                activities=u.activities,
                originals=u.originals,
                photos=u.photos,
                series=u.series,
                temporary=u.temporary,
                total=u.total,
            )
            for u in usage.by_user(db, base)
        ],
        database=usage.database_size(db),
        disk_free=free,
        disk_total=total,
        to_move=objects.left_to_move(base) if remote else None,
    )
