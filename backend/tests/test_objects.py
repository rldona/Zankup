"""Files in object storage (OS-813): every kind of file without the volume, and the move from it."""

from __future__ import annotations

import io
import zipfile
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlsplit

import boto3
import pytest
from botocore.exceptions import EndpointConnectionError
from fastapi.testclient import TestClient
from moto import mock_aws
from pydantic import SecretStr
from sqlalchemy import func, select

from tests.test_activities import SETTINGS, Ctx, ctx  # noqa: F401
from tests.test_admin_role import ids, second  # noqa: F401
from tests.test_m4 import jpeg_with_gps, run_jobs
from zankup import accounts, notify, objects, usage
from zankup.api import transfers
from zankup.backup import BackupError, run_backup
from zankup.core.config import Settings, get_settings
from zankup.db.models import DeletedUser, ImportRow, Job
from zankup.jobs.scheduler import Scheduler
from zankup.photos import get_photo_store
from zankup.storage import ImmutableFileError, IntegrityError, StorageError, get_raw_store, sha256

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures"
TCX = (FIXTURES / "tcx" / "run-2019-strava.tcx").read_bytes()


@pytest.fixture
def remote(tmp_path: Path) -> Iterator[Settings]:
    """An instance with a bucket, whose data directory does not exist."""
    objects.s3_client.cache_clear()
    notify._shared_vapid.clear()
    with mock_aws():
        for name in ("zankup-files", "zankup-backups"):
            boto3.client("s3", region_name="us-east-1").create_bucket(Bucket=name)
        yield SETTINGS.model_copy(
            update={
                "data_dir": tmp_path / "no-volume",
                "storage_s3_bucket": "zankup-files",
                "storage_s3_region": "us-east-1",
                "storage_s3_access_key_id": "key",
                "storage_s3_secret_access_key": SecretStr("secret"),
            }
        )
    objects.s3_client.cache_clear()
    notify._shared_vapid.clear()


@pytest.fixture
def bucket(remote: Settings) -> objects.S3ObjectStore:
    found = objects.bucket(remote)
    assert found is not None
    return found


@pytest.fixture
def http(ctx: Ctx, remote: Settings) -> TestClient:  # noqa: F811
    app: Any = ctx.http.app
    app.dependency_overrides[get_settings] = lambda: remote
    return ctx.http


def on_disk(settings: Settings, key: str, data: bytes = b"x") -> Path:
    path = settings.data_dir / key
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    path.chmod(0o444)
    return path


def schedule(ctx: Ctx, settings: Settings) -> Scheduler:  # noqa: F811
    return Scheduler(ctx.sessions, interval=None, owner_email=settings.owner_email, settings=settings)


# --- the stores ------------------------------------------------------------------------------------


def test_originals_keep_their_rules(remote: Settings, bucket: objects.S3ObjectStore) -> None:
    store = get_raw_store(remote)
    stored = store.put("1/garmin/1.fit", b"fit")
    assert (stored.sha256, stored.size) == (sha256(b"fit"), 3)
    assert bucket.sizes("") == {"raw/1/garmin/1.fit": 3}
    assert store.exists("1/garmin/1.fit") and not store.exists("1/garmin/2.fit")
    assert store.get("1/garmin/1.fit", stored.sha256) == b"fit"
    store.put("1/garmin/1.fit", b"fit")
    with pytest.raises(ImmutableFileError):
        store.put("1/garmin/1.fit", b"other")
    with pytest.raises(IntegrityError):
        store.get("1/garmin/1.fit", sha256(b"other"))
    with pytest.raises(StorageError):
        store.get("1/garmin/2.fit")
    with pytest.raises(StorageError):
        store.get("../1.fit")


def test_a_network_failure_is_not_a_missing_file(remote: Settings, monkeypatch: pytest.MonkeyPatch) -> None:
    on_disk(remote, "raw/1/garmin/1.fit", b"old")
    found = objects.bucket(remote)
    assert found is not None

    def down(**_: object) -> None:
        raise EndpointConnectionError(endpoint_url="https://example.com")

    monkeypatch.setattr(found.client, "get_object", down)
    monkeypatch.setattr(found.client, "put_object", down)
    with pytest.raises(objects.ObjectStoreError) as raised:
        get_raw_store(remote).put("1/garmin/1.fit", b"new")
    assert not isinstance(raised.value, FileNotFoundError)


def test_files_that_cannot_be_deleted_are_reported(
    bucket: objects.S3ObjectStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    refused = {"Errors": [{"Key": "a", "Message": "Access Denied"}]}
    monkeypatch.setattr(bucket.client, "delete_objects", lambda **_: refused)
    with pytest.raises(objects.ObjectStoreError, match="Access Denied"):
        bucket.delete(["a"])


def test_more_files_than_fit_in_a_page(bucket: objects.S3ObjectStore) -> None:
    keys = [f"photos/1/{n:04}.jpg" for n in range(1005)]
    for key in keys:
        bucket.put_bytes(key, b"x")
    assert list(bucket.sizes("photos/1/")) == keys
    bucket.delete(keys)
    assert bucket.sizes("") == {}


# --- without the volume ----------------------------------------------------------------------------


def test_everything_works_without_a_disk(
    ctx: Ctx,  # noqa: F811
    http: TestClient,
    remote: Settings,
    bucket: objects.S3ObjectStore,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    ctx.store = get_raw_store(remote)  # type: ignore[assignment]
    monkeypatch.setattr(transfers, "PART_SIZE", 1000)

    # An import in parts, each of which may reach a different replica.
    created = http.post("/api/imports", json={"filename": "run.tcx", "size": len(TCX)}).json()
    url, token, import_id = created["upload"]["url"], created["upload"]["token"], created["import"]["id"]
    parts = [TCX[at : at + 1000] for at in range(0, len(TCX), 1000)]
    assert len(parts) > 10
    for index, part in enumerate(parts):
        assert http.put(f"{url}/{index}", params={"token": token}, content=part).status_code == 204
    assert len(bucket.sizes(f"uploads/{import_id}/")) == len(parts)
    with ctx.sessions() as db:
        assert usage.by_user(db, remote)[0].temporary == len(TCX)
    assert http.post(f"/api/imports/{import_id}/finish").json()["status"] == "queued"
    run_jobs(ctx, remote)
    done = http.get(f"/api/imports/{import_id}").json()
    assert (done["status"], done["created"]) == ("done", 1), done
    assert bucket.sizes("uploads/") == {}
    assert list(bucket.sizes("raw/").values()) == [len(TCX)]

    # A photo.
    run = f"/api/activities/{ctx.ids['run']}/photos"
    photo = http.post(run, content=jpeg_with_gps(), headers={"Content-Type": "image/jpeg"}).json()
    assert len(bucket.sizes("photos/")) == 2
    assert http.get(f"/api/photos/{photo['id']}", params={"thumb": True}).content.startswith(b"\xff\xd8")

    # An export, downloaded straight from the bucket.
    http.post("/api/exports")
    run_jobs(ctx, remote)
    export = http.get("/api/exports").json()[0]
    assert export["status"] == "done", export
    answer = http.get(export["download_url"], follow_redirects=False)
    assert answer.status_code == 307
    link = urlsplit(answer.headers["location"])
    assert link.path.endswith(f"/{export['id']}.zip")
    assert "zankup-export-" in parse_qs(link.query)["response-content-disposition"][0]
    (key, size) = next(iter(bucket.sizes("exports/").items()))
    assert size == export["size"]
    with zipfile.ZipFile(io.BytesIO(bucket.get_bytes(key))) as archive:
        assert any(n.endswith(".tcx") for n in archive.namelist())
        assert any(n.startswith("photos/") for n in archive.namelist())

    assert http.delete(f"/api/photos/{photo['id']}").status_code == 204
    assert bucket.sizes("photos/") == {}
    out = http.get("/api/instance/storage").json()
    assert (out["disk_free"], out["disk_total"], out["to_move"]) == (None, None, 0)
    assert not remote.data_dir.exists()


def test_an_incomplete_upload_says_so(ctx: Ctx, http: TestClient, remote: Settings) -> None:  # noqa: F811
    created = http.post("/api/imports", json={"filename": "run.tcx", "size": len(TCX)}).json()
    url, token, import_id = created["upload"]["url"], created["upload"]["token"], created["import"]["id"]
    assert http.put(f"{url}/0", params={"token": token}, content=TCX).status_code == 204
    http.post(f"/api/imports/{import_id}/finish")
    transfers.remove_upload(remote, import_id)
    run_jobs(ctx, remote)
    row = http.get(f"/api/imports/{import_id}").json()
    assert row["status"] == "error" and "send the file again" in row["error"]


def test_replicas_share_the_push_key(remote: Settings, bucket: objects.S3ObjectStore) -> None:
    key = notify.vapid_key(remote).private_numbers()
    notify._shared_vapid.clear()  # another replica
    assert notify.vapid_key(remote).private_numbers() == key
    assert list(bucket.sizes("")) == [objects.VAPID_KEY]


# --- moving ----------------------------------------------------------------------------------------


def test_the_scheduler_moves_what_is_on_the_disk(
    ctx: Ctx,  # noqa: F811
    http: TestClient,
    remote: Settings,
    bucket: objects.S3ObjectStore,
) -> None:
    before = remote.model_copy(update={"storage_s3_bucket": None})
    push_key = notify.vapid_key(before).private_numbers()
    kept = {
        "raw/1/garmin/1.fit": b"fit",
        "photos/1/a.jpg": b"photo",
        "photos/1/a.thumb.jpg": b"t",
        "exports/1/1.zip": b"zip",
    }
    for key, data in kept.items():
        on_disk(remote, key, data)
    on_disk(remote, "raw/1/garmin/.tmp-1", b"half")
    on_disk(remote, "exports/1/2.part", b"half")

    # Before it is copied, everything is read from where it is.
    assert get_raw_store(remote).get("1/garmin/1.fit") == b"fit"
    assert get_photo_store(remote).read("1/a.jpg") == b"photo"
    assert http.get("/api/instance/storage").json()["to_move"] == 5

    schedule(ctx, remote).tick()
    schedule(ctx, remote).tick()  # once a day
    with ctx.sessions() as db:
        assert db.scalar(select(func.count()).select_from(Job).where(Job.kind == "move_files")) == 1
    run_jobs(ctx, remote)
    assert {k: bucket.get_bytes(k) for k in kept} == kept
    assert sorted(bucket.sizes("")) == sorted([*kept, objects.VAPID_KEY])
    assert objects.left_to_move(remote) == 0 and objects.move(remote).copied == 0
    assert (remote.data_dir / "raw/1/garmin/1.fit").exists()  # the move deletes nothing
    remote = remote.model_copy(update={"data_dir": remote.data_dir / "gone"})
    assert notify.vapid_key(remote).private_numbers() == push_key
    assert get_raw_store(remote).get("1/garmin/1.fit") == b"fit"


def test_what_is_deleted_while_moving_stays_deleted(
    remote: Settings, bucket: objects.S3ObjectStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    on_disk(remote, "photos/1/a.jpg")
    on_disk(remote, "photos/1/a.thumb.jpg")
    upload = objects.S3ObjectStore.upload

    def and_deleted(self: objects.S3ObjectStore, key: str, path: Path) -> None:
        upload(self, key, path)
        get_photo_store(remote).delete("1/a.jpg")
        upload(self, key, FIXTURES / "tcx" / "run-2019-strava.tcx")  # the copy lands after the deletion

    monkeypatch.setattr(objects.S3ObjectStore, "upload", and_deleted)
    assert objects.move(remote).copied == 0
    assert bucket.sizes("") == {} and objects.left_to_move(remote) == 0


def test_an_upload_begun_on_the_disk_ends_there(ctx: Ctx, http: TestClient, remote: Settings) -> None:  # noqa: F811
    created = http.post("/api/imports", json={"filename": "run.tcx", "size": len(TCX)}).json()
    url, token, import_id = created["upload"]["url"], created["upload"]["token"], created["import"]["id"]
    path = on_disk(remote, f"uploads/{import_id}.upload", b"\0" * len(TCX))
    path.chmod(0o644)
    assert objects.left_to_move(remote) == 1
    assert http.put(f"{url}/0", params={"token": token}, content=TCX).status_code == 204
    assert path.read_bytes() == TCX
    http.post(f"/api/imports/{import_id}/finish")
    run_jobs(ctx, remote)
    assert http.get(f"/api/imports/{import_id}").json()["status"] == "done"
    assert objects.left_to_move(remote) == 0


# --- deleting and backing up -----------------------------------------------------------------------


def test_a_deleted_account_leaves_nothing(
    ctx: Ctx,  # noqa: F811
    second: TestClient,  # noqa: F811
    remote: Settings,
    bucket: objects.S3ObjectStore,
) -> None:
    admin, other = ids(ctx.sessions)
    with ctx.sessions.begin() as db:
        upload = ImportRow(user_id=other, filename="a.zip", size=9)
        db.add(upload)
        db.flush()
        upload_id = upload.id
    mine = [f"raw/{admin}/garmin/1.fit", f"raw/{other}0/garmin/1.fit"]
    theirs = [f"raw/{other}/garmin/1.fit", f"photos/{other}/a.jpg", f"exports/{other}/1.zip"]
    for key in (*mine, *theirs, f"uploads/{upload_id}/00000"):
        bucket.put_bytes(key, b"x")
    leftover = on_disk(remote, f"raw/{other}/garmin/2.fit")
    with ctx.sessions() as db:
        accounts.delete_account(db, remote, other)
    assert sorted(bucket.sizes("")) == sorted(mine) and not leftover.exists()

    # A job that was still running writes one more: the scheduler looks once an hour.
    scheduler, when = schedule(ctx, remote), datetime(2026, 12, 1, 10, 5, tzinfo=UTC)
    scheduler.tick(when)
    bucket.put_bytes(theirs[0], b"x")
    scheduler.tick(when + timedelta(minutes=1))
    assert theirs[0] in bucket.sizes("")
    scheduler.tick(when + timedelta(hours=1))
    assert sorted(bucket.sizes("")) == sorted(mine)


def test_the_schedule_goes_on_when_the_storage_does_not_answer(
    ctx: Ctx,  # noqa: F811
    remote: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    with ctx.sessions.begin() as db:
        db.add(DeletedUser(user_id=99))
    settings = remote.model_copy(update={"backup_dir": remote.data_dir})

    def down(*_: object) -> None:
        raise objects.ObjectStoreError("down")

    monkeypatch.setattr(objects.S3ObjectStore, "sizes", down)
    schedule(ctx, settings).tick()
    with ctx.sessions() as db:
        assert db.scalar(select(func.count()).select_from(Job).where(Job.kind == "backup")) == 1


def test_backups_copy_from_the_bucket(remote: Settings, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("zankup.backup.dump_database", lambda settings, url, path: path.write_bytes(b"dump"))
    get_raw_store(remote).put("1/garmin/1.fit", b"one")
    on_disk(remote, "raw/1/garmin/2.fit", b"two")  # not moved yet
    destination = objects.S3ObjectStore(
        objects.s3_client(None, "us-east-1", "key", "secret"), "zankup-backups"
    )
    first = run_backup(remote, destination)
    assert (first.raw_uploaded, first.raw_total) == (2, 2)
    assert destination.get_bytes("raw/1/garmin/1.fit") == b"one"
    assert run_backup(remote, destination).raw_uploaded == 0

    same = remote.model_copy(update={"backup_s3_bucket": "zankup-files"})
    with pytest.raises(BackupError, match="bucket of their own"):
        run_backup(same, destination)


def test_the_command_moves_and_checks(
    remote: Settings, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr("zankup.core.config.get_settings", lambda: remote)
    on_disk(remote, "raw/1/garmin/1.fit")
    assert objects.main(["check"]) == 1
    assert objects.main(["move"]) == 0
    assert "1 files copied, 1 in all" in capsys.readouterr().out
    assert objects.main(["check"]) == 0
