"""The Welcome (`/api/welcome`, OS-808): the first run of a new account, on the web and in the apps.

It has three steps: who you are (required: without it there are no zones, load or estimates), where your
activities come from (required too, but a Strava export takes hours to arrive, so it does not hold anyone
back) and what is optional. What each step saves goes to its usual endpoint (the profile, the settings,
the keys, the imports); this says what is still missing and remembers that the Welcome is over.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import exists, select
from sqlalchemy.orm import Session

from zankup.api.keys import key_configured
from zankup.api.routing import protected_router
from zankup.auth.deps import CurrentUser, DbSession
from zankup.auth.routes import Me, me_of
from zankup.core.config import Settings, get_settings
from zankup.db.models import Activity, ImportRow, User, UserSettings

router = protected_router(prefix="/api/welcome", tags=["welcome"])
BaseSettings = Annotated[Settings, Depends(get_settings)]

Missing = Literal["display_name", "birth_date", "weight_kg", "hr_max", "sports"]


class Welcome(BaseModel):
    done: bool = Field(description="They finished it: the app opens as usual")
    missing: list[Missing] = Field(description="What is still needed about the person")
    activities: bool = Field(description="At least one activity is here")
    importing: bool = Field(description="An import is waiting or running")
    garmin: bool = Field(description="Their Garmin key is set")


def missing(db: Session, user: User) -> list[Missing]:
    settings = db.get(UserSettings, user.id)
    have: dict[Missing, object] = {
        "display_name": user.display_name,
        "birth_date": user.birth_date,
        "weight_kg": user.weight_kg,
        "hr_max": settings.hr_max if settings else None,
        "sports": user.sports,
    }
    return [name for name, value in have.items() if not value]


@router.get("", operation_id="getWelcome")
def get_welcome(db: DbSession, user: CurrentUser, base: BaseSettings) -> Welcome:
    """What the Welcome still needs."""
    importing = exists().where(ImportRow.user_id == user.id, ImportRow.status.in_(("queued", "running")))
    return Welcome(
        done=user.welcomed_at is not None,
        missing=missing(db, user),
        activities=bool(db.scalar(select(exists().where(Activity.user_id == user.id)))),
        importing=bool(db.scalar(select(importing))),
        garmin=key_configured(db, base, user, "garmin"),
    )


@router.post("/finish", operation_id="finishWelcome")
def finish_welcome(db: DbSession, user: CurrentUser) -> Me:
    """The Welcome is over. Answers 409 while something about the person is missing."""
    if left := missing(db, user):
        raise HTTPException(status.HTTP_409_CONFLICT, f"Still missing: {', '.join(left)}")
    if user.welcomed_at is None:
        user.welcomed_at = datetime.now(UTC)
        db.commit()
    return me_of(user)
