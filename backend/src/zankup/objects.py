"""Where files are kept: a disk, or S3-compatible object storage (OS-813).

`files(settings)` is the instance's own: DATA_DIR, or the bucket in STORAGE_S3_* when there is one. Keys
are the paths under DATA_DIR (`raw/…`, `photos/…`, `exports/…`, `uploads/…`), the same in both.

An instance that moves to a bucket has its files on the disk still. Until the `move_files` job has copied
them (`move`), `MovingStore` reads whatever the bucket lacks from the disk, so nothing goes missing
meanwhile. The disk's copies are never deleted by the move: the owner removes the volume.

A file that is not there raises FileNotFoundError; any other trouble, ObjectStoreError. They are told
apart so that a network failure is never taken for a missing file.
"""

from __future__ import annotations

import logging
import tempfile
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import TYPE_CHECKING, Protocol

from zankup.core.config import Settings

if TYPE_CHECKING:
    from mypy_boto3_s3 import S3Client

log = logging.getLogger("zankup.objects")

VAPID_KEY = "vapid_private.pem"
# What moves from the disk to the bucket. Unfinished uploads end where they began.
MOVED = ("raw/", "photos/", "exports/")
UPLOADS = "uploads/"


class ObjectStoreError(OSError):
    """The storage did not do what was asked."""


class ObjectStore(Protocol):
    def upload(self, key: str, path: Path) -> None: ...
    def download(self, key: str, path: Path) -> None: ...
    def put_bytes(self, key: str, data: bytes) -> None: ...
    def get_bytes(self, key: str) -> bytes: ...
    def exists(self, key: str) -> bool: ...
    def sizes(self, prefix: str) -> dict[str, int]: ...
    def delete(self, keys: list[str]) -> None: ...


class LocalObjectStore:
    """A directory: DATA_DIR, or a second disk for the backups."""

    def __init__(self, root: Path) -> None:
        self.root = root.resolve()

    def path(self, key: str) -> Path:
        path = (self.root / key).resolve()
        if not path.is_relative_to(self.root):
            raise ObjectStoreError(f"Invalid key: {key}")
        return path

    def upload(self, key: str, path: Path) -> None:
        self.put_bytes(key, path.read_bytes())

    def download(self, key: str, path: Path) -> None:
        path.write_bytes(self.path(key).read_bytes())

    def put_bytes(self, key: str, data: bytes) -> None:
        target = self.path(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)

    def get_bytes(self, key: str) -> bytes:
        return self.path(key).read_bytes()

    def exists(self, key: str) -> bool:
        return self.path(key).is_file()

    def sizes(self, prefix: str) -> dict[str, int]:
        base = self.path(prefix) if prefix else self.root
        found: dict[str, int] = {}
        for path in base.rglob("*") if base.exists() else ():
            try:
                if path.is_file():
                    found[path.relative_to(self.root).as_posix()] = path.stat().st_size
            except FileNotFoundError:  # removed meanwhile
                continue
        return found

    def delete(self, keys: list[str]) -> None:
        for key in keys:
            self.path(key).unlink(missing_ok=True)


@contextmanager
def _s3_errors(key: str) -> Iterator[None]:
    from boto3.exceptions import Boto3Error
    from botocore.exceptions import BotoCoreError, ClientError

    try:
        yield
    except ClientError as error:
        if error.response.get("Error", {}).get("Code") in ("404", "NoSuchKey", "NotFound"):
            raise FileNotFoundError(key) from None
        raise ObjectStoreError(f"{key}: {error}") from error
    except (BotoCoreError, Boto3Error) as error:
        raise ObjectStoreError(f"{key}: {error}") from error


class S3ObjectStore:
    def __init__(self, client: S3Client, bucket: str) -> None:
        self.client, self.bucket = client, bucket

    def upload(self, key: str, path: Path) -> None:
        with _s3_errors(key):
            self.client.upload_file(str(path), self.bucket, key)

    def download(self, key: str, path: Path) -> None:
        with _s3_errors(key):
            self.client.download_file(self.bucket, key, str(path))

    def put_bytes(self, key: str, data: bytes) -> None:
        with _s3_errors(key):
            self.client.put_object(Bucket=self.bucket, Key=key, Body=data)

    def get_bytes(self, key: str) -> bytes:
        with _s3_errors(key):
            return self.client.get_object(Bucket=self.bucket, Key=key)["Body"].read()

    def exists(self, key: str) -> bool:
        try:
            with _s3_errors(key):
                self.client.head_object(Bucket=self.bucket, Key=key)
        except FileNotFoundError:
            return False
        return True

    def sizes(self, prefix: str) -> dict[str, int]:
        found: dict[str, int] = {}
        with _s3_errors(prefix):
            pages = self.client.get_paginator("list_objects_v2").paginate(Bucket=self.bucket, Prefix=prefix)
            for page in pages:
                for item in page.get("Contents", []):
                    found[item["Key"]] = item["Size"]
        return found

    def delete(self, keys: list[str]) -> None:
        for start in range(0, len(keys), 1000):
            chunk = [{"Key": key} for key in keys[start : start + 1000]]
            with _s3_errors(chunk[0]["Key"]):
                answer = self.client.delete_objects(
                    Bucket=self.bucket,
                    Delete={"Objects": chunk, "Quiet": True},  # type: ignore[typeddict-item]
                )
            if errors := answer.get("Errors"):  # the request itself succeeds
                raise ObjectStoreError(f"{len(errors)} files were not deleted: {errors[0].get('Message')}")

    def link(self, key: str, filename: str, seconds: int) -> str:
        """A URL to download it straight from the bucket, for a while."""
        with _s3_errors(key):
            return self.client.generate_presigned_url(
                "get_object",
                Params={
                    "Bucket": self.bucket,
                    "Key": key,
                    "ResponseContentDisposition": f'attachment; filename="{filename}"',
                },
                ExpiresIn=seconds,
            )


class MovingStore:
    """The bucket, with the disk the files came from behind it."""

    def __init__(self, bucket: S3ObjectStore, disk: LocalObjectStore) -> None:
        self.bucket, self.disk = bucket, disk

    def upload(self, key: str, path: Path) -> None:
        self.bucket.upload(key, path)

    def download(self, key: str, path: Path) -> None:
        try:
            self.bucket.download(key, path)
        except FileNotFoundError:
            self.disk.download(key, path)

    def put_bytes(self, key: str, data: bytes) -> None:
        self.bucket.put_bytes(key, data)

    def get_bytes(self, key: str) -> bytes:
        try:
            return self.bucket.get_bytes(key)
        except FileNotFoundError:
            return self.disk.get_bytes(key)

    def exists(self, key: str) -> bool:
        return self.bucket.exists(key) or self.disk.exists(key)

    def sizes(self, prefix: str) -> dict[str, int]:
        return self.disk.sizes(prefix) | self.bucket.sizes(prefix)

    def delete(self, keys: list[str]) -> None:
        self.disk.delete(keys)  # first, so that the move does not bring them back
        self.bucket.delete(keys)


@lru_cache(maxsize=8)
def s3_client(endpoint: str | None, region: str, key_id: str | None, secret: str | None) -> S3Client:
    """One client per account: making one is slow, and they can be shared between threads."""
    import boto3
    from botocore.config import Config

    return boto3.client(
        "s3",
        endpoint_url=endpoint or None,  # empty, as in .env.example: AWS itself
        region_name=region,
        aws_access_key_id=key_id,
        aws_secret_access_key=secret,
        config=Config(
            s3={"addressing_style": "virtual"},
            signature_version="s3v4",
            retries={"mode": "standard"},
            connect_timeout=10,
            max_pool_connections=20,
        ),
    )


def bucket(settings: Settings) -> S3ObjectStore | None:
    """The instance's bucket, or None when its files are on the disk."""
    if not settings.storage_s3_bucket:
        return None
    secret = settings.storage_s3_secret_access_key
    client = s3_client(
        settings.storage_s3_endpoint,
        settings.storage_s3_region,
        settings.storage_s3_access_key_id,
        secret.get_secret_value() if secret else None,
    )
    return S3ObjectStore(client, settings.storage_s3_bucket)


def files(settings: Settings) -> ObjectStore:
    disk = LocalObjectStore(settings.data_dir)
    remote = bucket(settings)
    return disk if remote is None else MovingStore(remote, disk)


# --- from the disk to the bucket -------------------------------------------------------------------


@dataclass(frozen=True)
class Moved:
    copied: int
    total: int


def _on_disk(disk: LocalObjectStore) -> dict[str, int]:
    """What has to be in the bucket (files still being written do not)."""
    found = {key: size for prefix in MOVED for key, size in disk.sizes(prefix).items()}
    if disk.exists(VAPID_KEY):
        found[VAPID_KEY] = disk.path(VAPID_KEY).stat().st_size
    return {
        k: size
        for k, size in found.items()
        if not k.rsplit("/", 1)[-1].startswith(".") and not k.endswith(".part")
    }


def anything_on_disk(settings: Settings) -> bool:
    """Whether there may be something to move: quick, without looking into every folder."""
    names = [prefix.rstrip("/") for prefix in MOVED]
    folders = [settings.data_dir / name for name in names]
    return (settings.data_dir / VAPID_KEY).is_file() or any(f.is_dir() and any(f.iterdir()) for f in folders)


def _missing(remote: S3ObjectStore, disk: LocalObjectStore) -> tuple[list[str], int]:
    here = _on_disk(disk)
    if not here:
        return [], 0
    there: dict[str, int] = {}
    for prefix in (*MOVED, VAPID_KEY):
        there |= remote.sizes(prefix)
    return sorted(key for key, size in here.items() if there.get(key) != size), len(here)


def left_to_move(settings: Settings) -> int:
    """Files that are only on the disk, unfinished uploads included: at 0 the disk can go."""
    remote = bucket(settings)
    if remote is None:
        return 0
    disk = LocalObjectStore(settings.data_dir)
    return len(_missing(remote, disk)[0]) + len(disk.sizes(UPLOADS))


def move(settings: Settings) -> Moved:
    """Copy to the bucket what is only on the disk. It can stop at any point and be run again."""
    remote = bucket(settings)
    if remote is None:
        raise ObjectStoreError("There is no object storage: set STORAGE_S3_*")
    disk = LocalObjectStore(settings.data_dir)
    missing, total = _missing(remote, disk)
    copied = 0
    for key in missing:
        try:
            remote.upload(key, disk.path(key))
        except FileNotFoundError:  # deleted since it was listed
            continue
        if not disk.exists(key):  # deleted while it was copied
            remote.delete([key])
            continue
        copied += 1
        if copied % 500 == 0:
            log.info("Moving files to object storage", extra={"copied": copied, "missing": len(missing)})
    log.info("Files are in object storage", extra={"copied": copied, "total": total})
    return Moved(copied, total)


@contextmanager
def scratch() -> Iterator[Path]:
    """A folder on this machine's own disk for the length of a job."""
    with tempfile.TemporaryDirectory(prefix="zankup-") as folder:
        yield Path(folder)


def main(argv: list[str] | None = None) -> int:
    """python -m zankup.objects move|check"""
    import argparse

    from zankup.core.config import get_settings
    from zankup.core.logging import configure_logging

    parser = argparse.ArgumentParser(prog="python -m zankup.objects", description="Files in object storage")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("move", help="copy to the bucket what is only in DATA_DIR")
    commands.add_parser("check", help="how many files are only in DATA_DIR")
    args = parser.parse_args(argv)
    settings = get_settings()
    configure_logging(settings.log_level, settings.effective_log_format)
    if bucket(settings) is None:
        print("There is no object storage: set STORAGE_S3_*")
        return 2
    try:
        if args.command == "move":
            moved = move(settings)
            print(f"{moved.copied} files copied, {moved.total} in all")
        left = left_to_move(settings)
    except ObjectStoreError as error:
        print(error)
        return 1
    print(f"{left} files are only in {settings.data_dir}")
    return 0 if left == 0 else 1


if __name__ == "__main__":
    import sys

    sys.exit(main())
