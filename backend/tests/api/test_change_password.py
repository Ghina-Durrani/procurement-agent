"""Changing one's own password (D-011). Real Argon2id hashes and real sessions; nothing mocked."""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AuditEvent, User, UserSession
from app.services.auth.passwords import hash_password, new_password_problem, verify_password
from tests.api.auth_helpers import session_cookie_for
from tests.db.db_factories import make_org, make_user

pytestmark = pytest.mark.integration

URL = "/api/v1/auth/password"
OLD = "correct horse battery staple"
NEW = "a brand new long passphrase"
COOKIE = "pa_session"


@pytest.fixture()
def user(session: Session) -> User:
    user = make_user(session, make_org(session))
    user.password_hash = hash_password(OLD)
    session.flush()
    return user


@pytest.fixture()
def signed_in(client: TestClient, user: User) -> TestClient:
    response = client.post("/api/v1/auth/login", json={"email": user.email, "password": OLD})
    assert response.status_code == 200
    return client


def change(client: TestClient, current: str = OLD, new: str = NEW):  # type: ignore[no-untyped-def]
    return client.post(URL, json={"current_password": current, "new_password": new})


def open_sessions(session: Session, user: User) -> list[UserSession]:
    return list(
        session.scalars(
            select(UserSession).where(UserSession.user_id == user.id, UserSession.revoked_at.is_(None))
        )
    )


def actions(session: Session, user: User) -> list[str]:
    return list(
        session.scalars(
            select(AuditEvent.action).where(AuditEvent.entity_id == user.id).order_by(AuditEvent.id)
        )
    )


# --- success ---------------------------------------------------------------------------------


def test_change_works_and_only_the_new_password_signs_in(
    signed_in: TestClient, session: Session, user: User
) -> None:
    response = change(signed_in)
    assert response.status_code == 204
    assert response.headers["cache-control"] == "no-store"
    session.refresh(user)
    assert user.password_hash is not None and user.password_hash.startswith("$argon2id$")
    assert verify_password(user.password_hash, NEW) and not verify_password(user.password_hash, OLD)

    login = "/api/v1/auth/login"
    assert signed_in.post(login, json={"email": user.email, "password": OLD}).status_code == 401
    assert signed_in.post(login, json={"email": user.email, "password": NEW}).status_code == 200
    assert actions(session, user) == ["SIGNED_IN", "PASSWORD_CHANGED", "SIGN_IN_FAILED", "SIGNED_IN"]


def test_this_browser_gets_a_fresh_session_and_others_are_signed_out(
    signed_in: TestClient, session: Session, user: User
) -> None:
    old_token = signed_in.cookies[COOKIE]
    _, other_device = session_cookie_for(session, user)
    assert len(open_sessions(session, user)) == 2

    response = change(signed_in)
    assert "HttpOnly" in response.headers["set-cookie"]
    new_token = signed_in.cookies[COOKIE]
    assert new_token != old_token
    assert len(open_sessions(session, user)) == 1

    assert signed_in.get("/api/v1/me").status_code == 200  # this browser carries on
    for token in (old_token, other_device):
        assert signed_in.get("/api/v1/me", headers={"Cookie": f"{COOKIE}={token}"}).status_code == 401


# --- refused ---------------------------------------------------------------------------------


def test_signed_out_cannot_change_a_password(client: TestClient, user: User) -> None:
    assert change(client).status_code == 401


def test_wrong_current_password_is_refused_and_counted(
    signed_in: TestClient, session: Session, user: User
) -> None:
    response = change(signed_in, current="not my password")
    assert response.status_code == 422
    assert response.json()["field_errors"] == {"current_password": "The current password is not correct."}
    session.refresh(user)
    assert user.failed_login_count == 1
    assert user.password_hash is not None and verify_password(user.password_hash, OLD)
    assert signed_in.get("/api/v1/me").status_code == 200  # one slip does not sign out


def test_five_wrong_current_passwords_sign_everyone_out(
    signed_in: TestClient, session: Session, user: User
) -> None:
    for _ in range(4):
        assert change(signed_in, current="not my password").status_code == 422
    response = change(signed_in, current="not my password")
    assert response.status_code == 401
    assert "signed out" in response.json()["message"]
    assert open_sessions(session, user) == []
    session.refresh(user)
    assert user.locked_until is not None
    # Sign-in is paused too, even with the right password.
    login = signed_in.post("/api/v1/auth/login", json={"email": user.email, "password": OLD})
    assert login.status_code == 401
    assert actions(session, user).count("PASSWORD_CHANGE_FAILED") == 5


def test_paused_account_cannot_change_even_with_the_right_password(
    signed_in: TestClient, session: Session, user: User
) -> None:
    from datetime import UTC, datetime, timedelta

    user.locked_until = datetime.now(UTC) + timedelta(minutes=10)
    session.flush()
    response = change(signed_in)
    assert response.status_code == 422
    assert "Too many wrong passwords" in response.json()["field_errors"]["current_password"]
    session.refresh(user)
    assert user.password_hash is not None and verify_password(user.password_hash, OLD)


@pytest.mark.parametrize(
    ("new", "message"),
    [
        ("short", "Use at least 12 characters."),
        ("Password1234", "This password is too common. Choose something harder to guess."),
        ("zzzzzzzzzzzzzz", "This password is too common. Choose something harder to guess."),
        (OLD, "Choose a password different from your current one."),
    ],
)
def test_weak_new_passwords_are_refused_with_a_reason(
    signed_in: TestClient, session: Session, user: User, new: str, message: str
) -> None:
    response = change(signed_in, new=new)
    assert response.status_code == 422
    assert response.json()["field_errors"] == {"new_password": message}
    session.refresh(user)
    assert user.password_hash is not None and verify_password(user.password_hash, OLD)


def test_a_password_built_from_the_email_is_refused(
    signed_in: TestClient, user: User
) -> None:
    local = user.email.split("@")[0]
    response = change(signed_in, new=f"{local}-is-my-password")
    assert response.json()["field_errors"] == {"new_password": "Do not use your email address in your password."}


def test_oversized_or_unexpected_input_is_refused(signed_in: TestClient) -> None:
    assert change(signed_in, new="x" * 129).status_code == 422
    body = {"current_password": OLD, "new_password": NEW, "email": "someone@else.test"}
    assert signed_in.post(URL, json=body).status_code == 422


def test_passwords_never_appear_in_answers_or_the_audit(
    signed_in: TestClient, session: Session, user: User
) -> None:
    responses = [change(signed_in, current="guess-number-one"), change(signed_in, new="Password1234"), change(signed_in)]
    for response in responses:
        for secret in (OLD, NEW, "guess-number-one", "Password1234"):
            assert secret not in response.text
    details = " ".join(str(e.details) for e in session.scalars(select(AuditEvent).where(AuditEvent.entity_id == user.id)))
    for secret in (OLD, NEW, "guess-number-one"):
        assert secret not in details


def test_another_site_cannot_change_the_password(signed_in: TestClient, user: User) -> None:
    response = signed_in.post(
        URL, json={"current_password": OLD, "new_password": NEW}, headers={"Origin": "https://evil.example"}
    )
    assert response.status_code == 403


# --- the rules on their own ------------------------------------------------------------------


@pytest.mark.parametrize(
    ("password", "ok"),
    [
        ("a" * 11 + "b", True),
        ("abcdefghijk", False),  # 11 characters
        ("PASSWORD1234", False),  # common, any case
        ("x" * 129, False),
        ("my own long sentence 2026", True),
    ],
)
def test_new_password_rules(password: str, ok: bool) -> None:
    assert (new_password_problem(password, "someone@example.test") is None) is ok


def test_short_email_names_do_not_block_ordinary_words() -> None:
    # "ali@..." must not forbid every password that contains "ali" (as in "quality").
    assert new_password_problem("quality assurance plan", "ali@example.test") is None
