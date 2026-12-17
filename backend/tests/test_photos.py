"""PhotoStore on its own (no database): re-encoding, size limits and lazy Pillow import."""

import io
import subprocess
import sys

import pytest
from PIL import Image

from zankup import photos
from zankup.photos import FULL_PX, THUMB_PX, PhotoError, PhotoStore


def _jpeg(size: tuple[int, int], exif: bool = False) -> bytes:
    image = Image.new("RGB", size, (200, 30, 30))
    out = io.BytesIO()
    if exif:
        data = Image.Exif()
        data[0x010F] = "TestCamera"
        image.save(out, "JPEG", exif=data)
    else:
        image.save(out, "JPEG")
    return out.getvalue()


def test_importing_photos_does_not_load_pillow() -> None:
    code = "import sys, zankup.photos; sys.exit(1 if 'PIL' in sys.modules else 0)"
    assert subprocess.run([sys.executable, "-c", code], check=False).returncode == 0


def test_save_reencodes_without_metadata_and_bounds_both_sizes(tmp_path) -> None:
    store = PhotoStore(tmp_path)
    saved = store.save(7, _jpeg((FULL_PX + 500, 400), exif=True))
    assert saved.key.startswith("7/") and saved.key.endswith(".jpg")
    assert (saved.width, saved.height) == (FULL_PX, round(400 * FULL_PX / (FULL_PX + 500)))
    with Image.open(io.BytesIO(store.read(saved.key))) as full:
        assert not full.getexif()
    with Image.open(io.BytesIO(store.read(saved.key, thumb=True))) as thumb:
        assert max(thumb.size) == THUMB_PX
    store.delete(saved.key)
    with pytest.raises(FileNotFoundError):
        store.read(saved.key)


@pytest.mark.filterwarnings("ignore::PIL.Image.DecompressionBombWarning")
def test_save_refuses_unreadable_and_oversized_images(tmp_path, monkeypatch) -> None:
    store = PhotoStore(tmp_path)
    with pytest.raises(PhotoError):
        store.save(1, b"not an image")
    # 144 px: above the limit (explicit check) but below Pillow's own bomb error at twice the limit.
    monkeypatch.setattr(photos, "MAX_PIXELS", 100)
    with pytest.raises(PhotoError, match="too large"):
        store.save(1, _jpeg((12, 12)))
    assert not list(tmp_path.rglob("*.jpg"))


@pytest.mark.parametrize("key", ["../x.jpg", "nokey.jpg", "1/a.png"])
def test_invalid_keys_are_refused(tmp_path, key: str) -> None:
    with pytest.raises(PhotoError):
        PhotoStore(tmp_path).path(key)
