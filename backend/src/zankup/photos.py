"""Activity photos (OS-412).

Every photo is re-encoded when it arrives: turned upright, at most `FULL_PX` on its longest side, as
JPEG and **without any metadata** (EXIF, GPS position, camera). So nothing that is later shared can
reveal where a photo was taken. A thumbnail of `THUMB_PX` is kept next to it for the feed.

They are kept as photos/{user_id}/{uuid}.jpg (and .thumb.jpg), on the disk or in object storage
(zankup.objects). Unlike original activity files, photos can be removed.
"""

from __future__ import annotations

import io
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING

from zankup.core.config import Settings
from zankup.objects import LocalObjectStore, ObjectStore, files

if TYPE_CHECKING:
    from PIL import Image

FULL_PX = 2048
THUMB_PX = 480
MAX_PIXELS = 60_000_000  # larger than any phone photo; refuses decompression bombs
PHOTO_TYPES = (".jpg", ".jpeg", ".png", ".webp", ".heic")


class PhotoError(ValueError):
    """Not an image we can read."""


@dataclass(frozen=True)
class SavedPhoto:
    key: str
    width: int
    height: int


def _encode(image: Image.Image, size: int) -> bytes:
    from PIL import Image

    copy = image.copy()
    copy.thumbnail((size, size), Image.Resampling.LANCZOS)
    out = io.BytesIO()
    copy.save(out, "JPEG", quality=85, optimize=True, progressive=True)  # no exif= : no metadata
    return out.getvalue()


class PhotoStore:
    def __init__(self, objects: ObjectStore | Path, prefix: str = "") -> None:
        self.objects = LocalObjectStore(objects) if isinstance(objects, Path) else objects
        self.prefix = prefix

    def name(self, key: str, thumb: bool = False) -> str:
        if "/" not in key or ".." in key or not key.endswith(".jpg"):
            raise PhotoError("Invalid photo key")
        return self.prefix + (key.removesuffix(".jpg") + ".thumb.jpg" if thumb else key)

    def save(self, user_id: int, data: bytes) -> SavedPhoto:
        from PIL import Image, ImageOps, UnidentifiedImageError

        Image.MAX_IMAGE_PIXELS = MAX_PIXELS
        try:
            with Image.open(io.BytesIO(data)) as source:
                if source.width * source.height > MAX_PIXELS:
                    raise PhotoError("The image is too large")
                image = ImageOps.exif_transpose(source).convert("RGB")
        except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as error:
            raise PhotoError("Not an image that can be read") from error
        key = f"{user_id}/{uuid.uuid4().hex}.jpg"
        full = _encode(image, FULL_PX)
        thumb = _encode(image, THUMB_PX)
        self.objects.put_bytes(self.name(key), full)
        self.objects.put_bytes(self.name(key, thumb=True), thumb)
        with Image.open(io.BytesIO(full)) as saved:
            return SavedPhoto(key, saved.width, saved.height)

    def read(self, key: str, thumb: bool = False) -> bytes:
        return self.objects.get_bytes(self.name(key, thumb))

    def delete(self, key: str) -> None:
        self.objects.delete([self.name(key), self.name(key, thumb=True)])


def get_photo_store(settings: Settings) -> PhotoStore:
    return PhotoStore(files(settings), "photos/")
