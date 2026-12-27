"""Scheduled backups and restore (OS-114): the database and the original FIT files, away from where they are
kept (the volume, or a bucket: zankup.objects).

A backup is:
- `db/zankup-YYYY-MM-DD.dump`: `pg_dump --format=custom` of the whole database. The last
  BACKUP_KEEP_DAYS are kept.
- `raw/<user>/<source>/<id>.fit`: the original files. They never change (storage.py), so each one is
  uploaded once and kept for good: each run only adds the new ones.
- `latest.json`: which dump is the newest, with its SHA-256 and the number of files.

Everything else (streams, metrics) is in the database or can be recomputed from the FIT files. The
destination is any S3-compatible bucket (Railway, Cloudflare R2, Backblaze B2…) or a local directory.

    python -m zankup.backup run                       # back up now
    python -m zankup.backup list                      # what is stored
    python -m zankup.backup restore --database-url postgresql://… --data-dir ./restored [--date …]
"""

from __future__ import annotations

import argparse
import hashlib
import json
import logging
import os
import re
import shlex
import subprocess
import sys
import tempfile
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

from zankup.core.config import Settings
from zankup.objects import (
    LocalObjectStore,
    ObjectStore,
    ObjectStoreError,
    S3ObjectStore,
    files,
    s3_client,
    scratch,
)

log = logging.getLogger("zankup.backup")

DUMP_PREFIX = "db/"
RAW_PREFIX = "raw/"
MANIFEST = "latest.json"
DUMP_DATE = re.compile(r"-(\d{4}-\d{2}-\d{2})\.dump$")


class BackupError(RuntimeError):
    pass


# --- destination -----------------------------------------------------------------------------------


def backup_store(settings: Settings) -> ObjectStore | None:
    """Where backups go, or None when backups are not configured."""
    if settings.backup_s3_bucket:
        secret = settings.backup_s3_secret_access_key
        client = s3_client(
            settings.backup_s3_endpoint,
            settings.backup_s3_region,
            settings.backup_s3_access_key_id,
            secret.get_secret_value() if secret else None,
        )
        return S3ObjectStore(client, settings.backup_s3_bucket)
    if settings.backup_dir:
        return LocalObjectStore(settings.backup_dir)
    return None


# --- database --------------------------------------------------------------------------------------


def libpq_url(url: str) -> str:
    """postgresql+psycopg://… → postgresql://…, the form pg_dump and pg_restore understand."""
    scheme, _, rest = url.partition("://")
    return f"{scheme.split('+')[0]}://{rest}"


def _run(command: list[str], stdin: Path | None = None, stdout: Path | None = None) -> None:
    with (
        open(stdin, "rb") if stdin else open(os.devnull, "rb") as source,
        open(stdout, "wb") if stdout else open(os.devnull, "wb") as sink,
    ):
        result = subprocess.run(command, stdin=source, stdout=sink, stderr=subprocess.PIPE, check=False)
    if result.returncode != 0:
        error = result.stderr.decode(errors="replace").strip()[-1000:]
        raise BackupError(f"{Path(command[0]).name} failed ({result.returncode}): {error}")


def dump_database(settings: Settings, database_url: str, target: Path) -> None:
    command = [*shlex.split(settings.pg_dump_command), "--format=custom", "--no-owner", "--no-privileges"]
    _run([*command, f"--dbname={libpq_url(database_url)}"], stdout=target)


def restore_database(settings: Settings, database_url: str, dump: Path) -> None:
    """Into an empty (or disposable) database: existing objects are dropped first."""
    command = [*shlex.split(settings.pg_restore_command), "--clean", "--if-exists", "--no-owner"]
    _run([*command, "--no-privileges", "--exit-on-error", f"--dbname={libpq_url(database_url)}"], stdin=dump)


# --- backup and restore ----------------------------------------------------------------------------


@dataclass(frozen=True)
class BackupResult:
    dump_key: str
    dump_bytes: int
    raw_uploaded: int
    raw_total: int
    dumps_deleted: int


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as file:
        for block in iter(lambda: file.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def dump_date(key: str) -> date | None:
    """The day in a dump's name, whatever its prefix (dumps made under the earlier working name too)."""
    match = DUMP_DATE.search(key)
    return date.fromisoformat(match.group(1)) if match else None


def dump_key(day: date) -> str:
    return f"{DUMP_PREFIX}zankup-{day.isoformat()}.dump"


def run_backup(
    settings: Settings,
    store: ObjectStore,
    *,
    database_url: str | None = None,
    today: date | None = None,
    deleted_users: Sequence[int] = (),
) -> BackupResult:
    """Dump the database, copy the new original files and remove what has expired, along with the files
    of the accounts that were deleted (OS-812)."""
    if settings.storage_s3_bucket and (settings.storage_s3_bucket, settings.storage_s3_endpoint or None) == (
        settings.backup_s3_bucket,
        settings.backup_s3_endpoint or None,
    ):
        raise BackupError("Backups need a bucket of their own, not the one the files are in")
    today = today or datetime.now(UTC).date()
    with tempfile.TemporaryDirectory() as tmp:
        dump = Path(tmp) / "zankup.dump"
        dump_database(settings, database_url or settings.database_url, dump)
        key = dump_key(today)
        store.upload(key, dump)
        dump_bytes, dump_sha = dump.stat().st_size, _sha256(dump)

    stored = store.sizes(RAW_PREFIX)
    originals = files(settings)
    uploaded = total = 0
    with scratch() as folder:
        copy = folder / "original"
        for raw_key, size in sorted(originals.sizes(RAW_PREFIX).items()):
            if raw_key.rsplit("/", 1)[-1].startswith("."):  # still being written
                continue
            total += 1
            if stored.get(raw_key) == size:
                continue
            try:
                originals.download(raw_key, copy)
            except FileNotFoundError:  # its account was deleted meanwhile
                continue
            store.upload(raw_key, copy)
            uploaded += 1

    owners = {str(user_id) for user_id in deleted_users}
    gone = sorted(k for k in stored if k.removeprefix(RAW_PREFIX).split("/")[0] in owners)
    if gone:
        store.delete(gone)

    cutoff = today - timedelta(days=settings.backup_keep_days - 1)
    old = sorted(k for k in store.sizes(DUMP_PREFIX) if (d := dump_date(k)) is not None and d < cutoff)
    if old:
        store.delete(old)
    manifest = {
        "created_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "dump": key,
        "dump_sha256": dump_sha,
        "dump_bytes": dump_bytes,
        "raw_files": total,
    }
    store.put_bytes(MANIFEST, json.dumps(manifest, indent=2).encode())
    log.info(
        "Backup finished",
        extra={"dump": key, "dump_bytes": dump_bytes, "raw_uploaded": uploaded, "raw_total": total},
    )
    return BackupResult(key, dump_bytes, uploaded, total, len(old))


def restore(
    settings: Settings, store: ObjectStore, *, database_url: str, data_dir: Path, day: date | None = None
) -> tuple[str, int]:
    """Restore a dump (the latest, or that day's) into `database_url` and the FIT files into
    `data_dir/raw`. Returns (dump key, files restored)."""
    if day is None:
        manifest = json.loads(store.get_bytes(MANIFEST))
        key, expected = manifest["dump"], manifest["dump_sha256"]
    else:
        key, expected = dump_key(day), None
        if key not in store.sizes(DUMP_PREFIX):
            raise BackupError(f"There is no backup for {day}")
    with tempfile.TemporaryDirectory() as tmp:
        dump = Path(tmp) / "zankup.dump"
        store.download(key, dump)
        if expected and _sha256(dump) != expected:
            raise BackupError(f"{key} does not match the SHA-256 in {MANIFEST}")
        restore_database(settings, database_url, dump)

    raw_dir, restored = data_dir / "raw", 0
    for raw_key in sorted(store.sizes(RAW_PREFIX)):
        target = raw_dir / raw_key.removeprefix(RAW_PREFIX)
        if target.exists():
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        store.download(raw_key, target)
        target.chmod(0o444)  # read-only, like the raw store writes them
        restored += 1
    return key, restored


# --- command line ----------------------------------------------------------------------------------


def main(argv: list[str] | None = None) -> int:
    from zankup.core.config import get_settings
    from zankup.core.logging import configure_logging

    parser = argparse.ArgumentParser(prog="python -m zankup.backup", description="Backups and restore")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("run", help="back up now")
    commands.add_parser("list", help="list the stored database dumps")
    restore_cmd = commands.add_parser("restore", help="restore into a database and a data directory")
    restore_cmd.add_argument("--database-url", required=True, help="target database (it is overwritten)")
    restore_cmd.add_argument("--data-dir", type=Path, required=True, help="target for raw/ (the FIT files)")
    restore_cmd.add_argument("--date", type=date.fromisoformat, help="that day's dump instead of the latest")
    args = parser.parse_args(argv)

    settings = get_settings()
    configure_logging(settings.log_level, settings.effective_log_format)
    store = backup_store(settings)
    if store is None:
        print("Backups are not configured: set BACKUP_S3_* or BACKUP_DIR", file=sys.stderr)
        return 2
    try:
        if args.command == "run":
            result = run_backup(settings, store)
            print(
                f"{result.dump_key} ({result.dump_bytes // 1024} KB), "
                f"{result.raw_uploaded} new FIT files ({result.raw_total} in total)"
            )
        elif args.command == "list":
            for key, size in sorted(store.sizes(DUMP_PREFIX).items()):
                print(f"{key}  {size // 1024} KB")
        else:
            key, restored = restore(
                settings, store, database_url=args.database_url, data_dir=args.data_dir, day=args.date
            )
            print(f"Restored {key} and {restored} FIT files into {args.data_dir / 'raw'}")
    except (BackupError, ObjectStoreError) as error:
        print(error, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
