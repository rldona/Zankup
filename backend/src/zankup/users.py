"""The admin: the owner of the instance, whose settings and service keys it runs with (OS-802).

There is one admin per instance, created on demand with OWNER_EMAIL so the sync works before anyone
signs up; first-time sign-up (OS-221) takes over that same row. Everyone else is an ordinary user.
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from zankup.db.models import User, UserSettings


def find_admin(session: Session) -> User | None:
    return session.scalar(select(User).where(User.is_admin))


def ensure_owner(session: Session, email: str) -> User:
    """The instance's admin, created (with default settings) if there is none yet."""
    user = find_admin(session)
    if user is None:
        user = User(email=email, is_admin=True)
        session.add(user)
        session.flush()
        session.add(UserSettings(user_id=user.id))
        session.flush()
    return user
