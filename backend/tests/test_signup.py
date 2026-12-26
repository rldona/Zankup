"""Sign-up by invitation (OS-804): the admin's links, and the three ways to open an account with one."""

from __future__ import annotations

import re
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import parse_qs, urlparse

import httpx
import jwt
import pyotp
import pytest
import respx
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import create_engine, func, select, update
from sqlalchemy.orm import Session, sessionmaker

from tests.test_google import CLIENT_ID, JWK, KEY
from tests.test_passkeys import ORIGIN, RP_ID, Authenticator
from zankup.api.main import create_app
from zankup.auth import rate_limit, signup
from zankup.auth.deps import SESSION_COOKIE
from zankup.auth.google import CERTS_URL, TOKEN_URL
from zankup.auth.security import new_token
from zankup.core.config import Settings, get_settings
from zankup.db.models import Device, Invitation, Passkey, User, UserSettings
from zankup.db.session import get_engine, get_session

SETTINGS = Settings(  # type: ignore[call-arg]
    _env_file=None,
    environment="test",
    jwt_secret=SecretStr("test-secret"),
    run_worker=False,
    webauthn_rp_id=RP_ID,
    webauthn_origins=[ORIGIN],
    google_client_id=CLIENT_ID,
    google_client_secret=SecretStr("secret"),
    resend_api_key=SecretStr("re_x"),
)
PERSON = {"display_name": " Ana ", "email": " Ana@Example.com ", "accept": True, "language": "es"}
PASSWORD = "a long and unique passphrase"


class Ctx:
    def __init__(self, app: Any, sessions: sessionmaker[Session], admin_token: str) -> None:
        self.app, self.sessions = app, sessions
        self.admin = self.browser()
        self.admin.cookies.set(SESSION_COOKIE, admin_token)
        self.mail: list[tuple[str, str, str]] = []
        self.mail_works = True

    def browser(self) -> TestClient:
        return TestClient(self.app, base_url=ORIGIN, follow_redirects=False)

    def invite(self, note: str | None = "Ana") -> str:
        created = self.admin.post("/api/invitations", json={"note": note})
        assert created.status_code == 201
        url = created.json()["url"]
        assert url.startswith(f"{ORIGIN}/invite#")
        return str(url.split("#")[1])

    def code(self) -> str:
        found = re.search(r"\d{6}", self.mail[-1][1])
        assert found
        return found[0]

    def users(self) -> int:
        with self.sessions() as db:
            return db.scalar(select(func.count()).select_from(User)) or 0


@pytest.fixture
def ctx(database: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[Ctx]:
    limiter = rate_limit.LoginLimiter()
    for module in ("signup", "routes", "passkeys"):
        monkeypatch.setattr(f"zankup.auth.{module}.limiter", limiter)
    monkeypatch.setattr(signup, "pwned_count", lambda password: 0)
    engine = create_engine(database)
    sessions = sessionmaker(engine, expire_on_commit=False)

    def session() -> Iterator[Session]:
        with sessions() as db:
            yield db

    token, digest = new_token()
    with sessions.begin() as db:
        admin = User(
            email="me@example.com", password_hash="x", totp_enabled_at=datetime.now(UTC), is_admin=True
        )
        db.add(admin)
        db.flush()
        db.add(
            Device(
                user_id=admin.id,
                name="Browser",
                platform="web",
                refresh_token_hash=digest,
                expires_at=datetime.now(UTC) + timedelta(hours=1),
            )
        )
    app = create_app(SETTINGS)
    app.dependency_overrides[get_session] = session
    app.dependency_overrides[get_settings] = lambda: SETTINGS
    app.dependency_overrides[get_engine] = lambda: engine
    context = Ctx(app, sessions, token)

    def send(_settings: Settings, to: str, subject: str, text: str) -> bool:
        if context.mail_works:
            context.mail.append((to, subject, text))
        return context.mail_works

    monkeypatch.setattr(signup, "send_email", send)
    yield context
    engine.dispose()


def start(ctx: Ctx, client: TestClient, token: str, **changes: Any) -> httpx.Response:
    return client.post(
        "/api/signup/password", json={"token": token, "password": PASSWORD, **PERSON, **changes}
    )


def test_an_account_with_a_password(ctx: Ctx) -> None:
    token = ctx.invite()
    with ctx.sessions() as db:
        assert token not in db.scalars(select(Invitation.token_hash)).one()
    guest = ctx.browser()
    assert guest.post("/api/signup/check", json={"token": token}).json()["google"] is True

    step = start(ctx, guest, token)
    assert step.status_code == 200, step.text
    assert step.json()["email_code"] is True and step.json()["qr_svg"].startswith("<svg")
    assert ctx.mail[0][0] == "ana@example.com" and "tu código" in ctx.mail[0][1]
    assert ctx.users() == 1  # nothing is created until the last step
    totp = pyotp.TOTP(step.json()["secret"])

    def confirm(**changes: Any) -> httpx.Response:
        body = {"token": token, "email_code": ctx.code(), "totp_code": totp.now(), **changes}
        return guest.post("/api/signup/confirm", json=body)

    wrong = "000000" if ctx.code() != "000000" else "111111"
    assert confirm(email_code=wrong).status_code == 401
    assert confirm(totp_code="").status_code == 401
    assert ctx.users() == 1

    done = confirm()
    assert done.status_code == 200, done.text
    assert done.json()["me"]["email"] == "ana@example.com" and done.json()["me"]["display_name"] == "Ana"
    assert done.json()["me"]["is_admin"] is False and len(done.json()["recovery_codes"]) == 8
    assert guest.get("/api/auth/me").json()["email"] == "ana@example.com"
    with ctx.sessions() as db:
        user = db.scalars(select(User).where(User.email == "ana@example.com")).one()
        assert db.get_one(UserSettings, user.id).language == "es"
        row = db.scalars(select(Invitation)).one()
        assert row.user_id == user.id and row.used_at is not None and row.pending is None

    # It worked once: the same link opens nothing else.
    assert confirm().status_code == 410
    assert start(ctx, ctx.browser(), token, email="other@example.com").status_code == 410
    listed = ctx.admin.get("/api/invitations").json()[0]
    assert (listed["note"], listed["status"], listed["account"]) == ("Ana", "used", "ana@example.com")
    # And they sign in like anyone else.
    login = ctx.browser().post("/api/auth/login", json={"email": "ana@example.com", "password": PASSWORD})
    assert login.status_code == 200


def test_an_account_with_a_passkey(ctx: Ctx) -> None:
    token, guest, device = ctx.invite(), ctx.browser(), Authenticator()
    step = guest.post("/api/signup/passkey", json={"token": token, **PERSON}).json()
    assert step["options"]["user"]["name"] == "ana@example.com"
    other = {"challenge": "AAAA"}
    body = {"token": token, "email_code": ctx.code()}
    assert guest.post("/api/signup/confirm", json=body).status_code == 422
    forged = guest.post("/api/signup/confirm", json={**body, "credential": device.create(other)})
    assert forged.status_code == 400 and ctx.users() == 1
    done = guest.post("/api/signup/confirm", json={**body, "credential": device.create(step["options"])})
    assert done.status_code == 200, done.text
    assert done.json()["recovery_codes"] == []

    # The passkey signs in, and being the only way in it cannot be removed.
    browser = ctx.browser()
    options = browser.post("/api/auth/passkeys/login/options").json()["options"]
    entered = browser.post("/api/auth/passkeys/login", json={"credential": device.get(options)})
    assert entered.status_code == 200 and entered.json()["email"] == "ana@example.com"
    with ctx.sessions() as db:
        passkey = db.scalars(select(Passkey.id)).one()
    assert browser.delete(f"/api/auth/passkeys/{passkey}").status_code == 409


def google(ctx: Ctx, guest: TestClient, token: str, **claims: Any) -> str:
    """Through a fake Google and back: where the browser ends up."""
    begun = guest.post("/api/signup/google", json={"token": token, "accept": True, "language": "es"})
    assert begun.status_code == 200, begun.text
    query = parse_qs(urlparse(begun.json()["url"]).query)
    assert token not in begun.json()["url"]
    now = datetime.now(UTC)
    id_token = jwt.encode(
        {
            "iss": "https://accounts.google.com",
            "aud": CLIENT_ID,
            "iat": now,
            "exp": now + timedelta(minutes=5),
            "nonce": query["nonce"][0],
            "sub": "google-ana",
            "email": "Ana@gmail.com",
            "email_verified": True,
            "name": "Ana",
            **claims,
        },
        KEY,
        algorithm="RS256",
        headers={"kid": "k1"},
    )
    with respx.mock(assert_all_called=False) as fake:
        fake.get(CERTS_URL).respond(json={"keys": [JWK]})
        fake.post(TOKEN_URL).respond(json={"id_token": id_token})
        back = guest.get("/api/auth/google/callback", params={"code": "c", "state": query["state"][0]})
    return back.headers["location"].removeprefix(ORIGIN)


def test_an_account_with_google(ctx: Ctx) -> None:
    token, guest = ctx.invite(), ctx.browser()
    assert guest.post("/api/signup/google", json={"token": token, "accept": False}).status_code == 422
    assert google(ctx, guest, token, email_verified=False) == "/invite?error=google"
    assert (
        google(ctx, guest, token, email="me@example.com") == "/invite?error=taken"
    )  # never linked by itself
    assert ctx.users() == 1
    assert google(ctx, guest, token) == "/invite?done=1"
    me = guest.get("/api/auth/me").json()
    assert (me["email"], me["display_name"], me["google_linked"]) == ("ana@gmail.com", "Ana", True)
    assert ctx.mail == []  # Google has already checked the address


def test_a_link_withdrawn_while_at_google_opens_nothing(ctx: Ctx) -> None:
    token, guest = ctx.invite(), ctx.browser()
    begun = guest.post("/api/signup/google", json={"token": token, "accept": True})
    assert begun.status_code == 200
    with ctx.sessions.begin() as db:
        row = db.scalars(select(Invitation)).one()
        db.delete(row)
        db.flush()
        assert signup.finish_with_google(db, row.id, {"email": "a@b.com", "sub": "1"}, "en") == "gone"
    assert ctx.users() == 1


def test_without_a_good_invitation_nobody_gets_in(ctx: Ctx) -> None:
    expired, withdrawn = ctx.invite("Old"), ctx.invite("Gone")
    with ctx.sessions.begin() as db:
        db.execute(update(Invitation).where(Invitation.note == "Old").values(expires_at=datetime.now(UTC)))
    listed = {i["note"]: i for i in ctx.admin.get("/api/invitations").json()}
    assert (listed["Old"]["status"], listed["Gone"]["status"]) == ("expired", "pending")
    assert ctx.admin.delete(f"/api/invitations/{listed['Gone']['id']}").status_code == 204
    assert ctx.admin.delete(f"/api/invitations/{listed['Gone']['id']}").status_code == 404
    guest = ctx.browser()
    for token in (expired, withdrawn, "made-up"):
        assert start(ctx, guest, token).status_code == 410
    # Guessing is slowed down.
    codes = [guest.post("/api/signup/check", json={"token": str(i)}).status_code for i in range(4)]
    assert codes[-1] == 429
    assert ctx.users() == 1 and ctx.mail == []


def test_only_the_admin_invites(ctx: Ctx) -> None:
    token, guest = ctx.invite(), ctx.browser()
    assert guest.get("/api/invitations").status_code == 401
    assert google(ctx, guest, token) == "/invite?done=1"
    assert guest.get("/api/invitations").status_code == 403
    assert guest.post("/api/invitations", json={}).status_code == 403
    assert guest.delete("/api/invitations/1").status_code == 403


def test_details_are_checked(ctx: Ctx, monkeypatch: pytest.MonkeyPatch) -> None:
    token, guest = ctx.invite(), ctx.browser()
    for bad in ({"accept": False}, {"email": "nobody"}, {"display_name": "  "}, {"password": "short"}):
        assert start(ctx, guest, token, **bad).status_code == 422, bad
    assert start(ctx, guest, token, email="ME@example.com").status_code == 409
    monkeypatch.setattr(signup, "pwned_count", lambda password: 3)
    assert "breaches" in start(ctx, guest, token).text
    assert ctx.mail == []
    # Nothing was started, so there is nothing to confirm.
    assert guest.post("/api/signup/confirm", json={"token": token}).status_code == 409


def test_without_e_mail_the_address_is_taken_on_trust(ctx: Ctx) -> None:
    ctx.mail_works = False
    token, guest = ctx.invite(), ctx.browser()
    step = start(ctx, guest, token).json()
    assert step["email_code"] is False
    code = pyotp.TOTP(step["secret"]).now()
    done = guest.post("/api/signup/confirm", json={"token": token, "totp_code": code})
    assert done.status_code == 200, done.text


def test_codes_cannot_be_guessed_nor_mail_sent_without_end(ctx: Ctx) -> None:
    token, guest = ctx.invite(), ctx.browser()
    answers = [start(ctx, guest, token, email=f"p{i}@example.com").status_code for i in range(6)]
    assert answers == [200] * 5 + [429] and len(ctx.mail) == 5
    body = {"token": token, "email_code": "nope", "totp_code": "000000"}
    tries = [guest.post("/api/signup/confirm", json=body).status_code for _ in range(6)]
    assert tries == [401] * 5 + [429]


def test_an_unfinished_sign_up_expires(ctx: Ctx) -> None:
    token, guest = ctx.invite(), ctx.browser()
    step = start(ctx, guest, token).json()
    with ctx.sessions.begin() as db:
        row = db.scalars(select(Invitation)).one()
        row.pending = {**(row.pending or {}), "until": datetime.now(UTC).isoformat()}
    body = {"token": token, "email_code": ctx.code(), "totp_code": pyotp.TOTP(step["secret"]).now()}
    assert guest.post("/api/signup/confirm", json=body).status_code == 409
    assert start(ctx, guest, token).status_code == 200  # the invitation itself still works
