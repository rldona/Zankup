"""How much room each person's data takes (OS-811), for the admin to keep an eye on the server.

Files are measured where they are kept (the disk or object storage), one folder per person. In the
database only the activities' series are counted, by far its bulk; the rest is in the total. Sizes only:
nothing here says what the data is.
"""

from __future__ import annotations

import shutil
from dataclasses import dataclass
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from zankup import objects
from zankup.core.config import Settings
from zankup.db.models import Activity, ImportRow, Stream, User


@dataclass(frozen=True)
class UserUsage:
    user: User
    activities: int
    originals: int
    photos: int
    temporary: int
    series: int

    @property
    def total(self) -> int:
        return self.originals + self.photos + self.temporary + self.series


def folder_sizes(settings: Settings, name: str) -> dict[int, int]:
    """The bytes under `name/`, by the person whose folder it is in."""
    sizes: dict[int, int] = {}
    for key, size in objects.files(settings).sizes(f"{name}/").items():
        owner = key.split("/")[1]
        if owner.isdecimal():
            sizes[int(owner)] = sizes.get(int(owner), 0) + size
    return sizes


def _upload_size(path: Path) -> int:
    try:
        # What it takes so far: the file is given its full length before its parts arrive.
        return path.stat().st_blocks * 512
    except FileNotFoundError:
        return 0


def by_user(session: Session, settings: Settings) -> list[UserUsage]:
    """Everyone's, the largest first."""
    from zankup.api.transfers import part_owner, upload_path

    activities: dict[int, int] = {}
    for user_id, count in session.execute(select(Activity.user_id, func.count()).group_by(Activity.user_id)):
        activities[user_id] = count
    series: dict[int, int] = {}
    for user_id, size in session.execute(
        select(Stream.user_id, func.sum(func.octet_length(Stream.data))).group_by(Stream.user_id)
    ):
        series[user_id] = int(size)
    folders = {name: folder_sizes(settings, name) for name in ("raw", "photos", "exports")}
    parts: dict[int, int] = {}
    if remote := objects.bucket(settings):
        for key, size in remote.sizes(objects.UPLOADS).items():
            parts[part_owner(key)] = parts.get(part_owner(key), 0) + size
    uploads: dict[int, int] = {}
    for import_id, user_id in session.execute(select(ImportRow.id, ImportRow.user_id)):
        size = _upload_size(upload_path(settings, import_id)) + parts.get(import_id, 0)
        uploads[user_id] = uploads.get(user_id, 0) + size
    usage = [
        UserUsage(
            user=user,
            activities=activities.get(user.id, 0),
            originals=folders["raw"].get(user.id, 0),
            photos=folders["photos"].get(user.id, 0),
            temporary=folders["exports"].get(user.id, 0) + uploads.get(user.id, 0),
            series=series.get(user.id, 0),
        )
        for user in session.scalars(select(User).order_by(User.id))
    ]
    return sorted(usage, key=lambda u: -u.total)


def database_size(session: Session) -> int:
    return int(session.scalar(select(func.pg_database_size(func.current_database()))) or 0)


def disk(settings: Settings) -> tuple[int, int]:
    """(free, total) bytes of the disk the files are on."""
    folder = settings.data_dir
    while not folder.exists() and folder != folder.parent:
        folder = folder.parent
    usage = shutil.disk_usage(folder)
    return usage.free, usage.total
