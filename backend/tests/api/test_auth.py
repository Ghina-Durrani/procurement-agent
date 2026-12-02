"""Sign-in, sessions and the browser protections around them (D-011).

Real Argon2id hashes and real session rows in the test database; nothing is mocked.
"""
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from argon2 import PasswordHasher
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import AuditEvent, Organization, User, UserSession
from app.services.auth.passwords import hash_password, verify_password
from app.services.auth.service import SIGN_IN_FAILED
from app.services.intake.seed_demo import DEMO_REVIEWERS, seed
from tests.db.db_factories import make_org, make_user

pytestmark = pytest.mark.integration

LOGIN = "/api/v1/auth/login"
LOGOUT = "/api/v1/auth/logout"
ME = "/api/v1/me"
PASSWORD = "correct horse battery staple"
COOKIE = "pa_session"


@pytest.fixture()
def user(session: Session) -> User:
    user = make_user(session, make_org(session), role="MANAGER")
    user.password_hash = hash_password(PASSWORD)
    session.flush()
    return user


def sign_in(client: TestClient, email: str, password: str = PASSWORD):  # type: ignore[no-untyped-def]
    return client.post(LOGIN, json={"email": email, "password": password})


def audit_actions(session: Session, user: User) -> list[str]:
    return list(
        session.scalars(
            select(AuditEvent.action)
            .where(AuditEvent.entity_type == "user", AuditEvent.entity_id == user.id)
            .order_by(AuditEvent.id)
        )
    )


def session_rows(session: Session, user: User) -> list[UserSession]:
    return list(session.scalars(select(UserSession).where(UserSession.user_id == user.id)))


# --- signing in -------------------------------------------------------------------------------


def test_correct_password_signs_in_with_a_protected_cookie(
    client: TestClient, session: Session, user: User
) -> None:
    response = sign_in(client, user.email)
    assert response.status_code == 200
    # No company settings in this test: nobody counts as a reviewer (fail closed, D-067).
    assert response.json() == {
        "email": user.email, "full_name": user.full_name, "role": "MANAGER", "can_review": False,
        "can_audit": False,
    }
    assert response.headers["cache-control"] == "no-store"

    set_cookie = response.headers["set-cookie"]
    assert set_cookie.startswith(f"{COOKIE}=")
    assert "HttpOnly" in set_cookie
    assert "SameSite=strict" in set_cookie
    assert "Path=/" in set_cookie
    # A browser-session cookie: no lifetime, so closing the browser signs out.
    assert "Max-Age" not in set_cookie and "expires" not in set_cookie.lower()
    assert "Secure" not in set_cookie  # plain HTTP in development only

    assert client.get(ME).json()["email"] == user.email
    assert audit_actions(session, user) == ["SIGNED_IN"]


def test_only_a_hash_of_the_token_is_stored(
    client: TestClient, session: Session, user: User
) -> None:
    sign_in(client, user.email)
    token = client.cookies[COOKIE]
    [row] = session_rows(session, user)
    assert token not in row.token_hash and len(row.token_hash) == 64
    assert len(token) >= 43  # 32 random bytes
    assert row.organization_id == user.organization_id


def test_email_is_matched_without_case_or_spaces(client: TestClient, user: User) -> None:
    assert sign_in(client, f"  {user.email.upper()} ").status_code == 200


def test_every_sign_in_gets_a_new_token(client: TestClient, user: User) -> None:
    sign_in(client, user.email)
    first = client.cookies[COOKIE]
    sign_in(client, user.email)
    assert client.cookies[COOKIE] != first


@pytest.mark.parametrize("case", ["wrong password", "unknown email", "no password", "inactive user", "inactive company"])
def test_every_failure_gives_the_same_answer(
    client: TestClient, session: Session, user: User, case: str
) -> None:
    email, password = user.email, PASSWORD
    if case == "wrong password":
        password = "not the password at all"
    elif case == "unknown email":
        email = "nobody@example.test"
    elif case == "no password":
        user.password_hash = None
    elif case == "inactive user":
        user.is_active = False
    else:
        session.get_one(Organization, user.organization_id).is_active = False
    session.flush()

    response = sign_in(client, email, password)
    assert response.status_code == 401
    assert response.json() == {"code": "UNAUTHENTICATED", "message": SIGN_IN_FAILED, "field_errors": None}
    assert "set-cookie" not in response.headers
    assert session_rows(session, user) == []


def test_the_password_never_appears_in_any_answer(client: TestClient, user: User) -> None:
    for response in (sign_in(client, user.email), sign_in(client, user.email, "wrong-" + PASSWORD), client.get(ME)):
        assert PASSWORD not in response.text
        assert "argon2" not in response.text and "password_hash" not in response.text


def test_oversized_or_unexpected_input_is_refused(client: TestClient, user: User) -> None:
    assert sign_in(client, user.email, "x" * 129).status_code == 422
    assert client.post(LOGIN, json={"email": user.email, "password": PASSWORD, "role": "ADMIN"}).status_code == 422
    assert client.post(LOGIN, json={"email": user.email}).status_code == 422


def test_an_outdated_hash_is_upgraded_at_sign_in(
    client: TestClient, session: Session, user: User
) -> None:
    weak = PasswordHasher(time_cost=1, memory_cost=8, parallelism=1).hash(PASSWORD)
    user.password_hash = weak
    session.flush()
    assert sign_in(client, user.email).status_code == 200
    session.refresh(user)
    assert user.password_hash != weak
    assert user.password_hash is not None and verify_password(user.password_hash, PASSWORD)


# --- pausing after wrong passwords --------------------------------------------------------------


def test_five_wrong_passwords_pause_sign_in_even_for_the_right_one(
    client: TestClient, session: Session, user: User
) -> None:
    for _ in range(4):
        assert sign_in(client, user.email, "wrong password!").status_code == 401
    session.refresh(user)
    assert user.failed_login_count == 4 and user.locked_until is None

    assert sign_in(client, user.email, "wrong password!").status_code == 401
    session.refresh(user)
    assert user.locked_until is not None
    assert user.locked_until - datetime.now(UTC) > timedelta(minutes=14)

    response = sign_in(client, user.email)  # right password, still paused
    assert response.status_code == 401 and response.json()["message"] == SIGN_IN_FAILED
    assert session_rows(session, user) == []
    assert audit_actions(session, user) == ["SIGN_IN_FAILED"] * 5 + ["SIGN_IN_REFUSED_LOCKED"]

    # When the pause is over, the right password works and the counters start again.
    user.locked_until = datetime.now(UTC) - timedelta(seconds=1)
    session.flush()
    assert sign_in(client, user.email).status_code == 200
    session.refresh(user)
    assert user.failed_login_count == 0 and user.locked_until is None


def test_a_successful_sign_in_resets_the_count(
    client: TestClient, session: Session, user: User
) -> None:
    for _ in range(3):
        sign_in(client, user.email, "wrong password!")
    assert sign_in(client, user.email).status_code == 200
    session.refresh(user)
    assert user.failed_login_count == 0


def test_failed_attempts_are_audited_without_the_typed_password(
    client: TestClient, session: Session, user: User
) -> None:
    sign_in(client, user.email, "my-secret-guess-123")
    [event] = session.scalars(
        select(AuditEvent).where(AuditEvent.entity_id == user.id, AuditEvent.action == "SIGN_IN_FAILED")
    ).all()
    assert event.actor_user_id is None  # nobody proved who was typing
    assert "my-secret-guess-123" not in str(event.details)


# --- sessions ending --------------------------------------------------------------------------


def test_sign_out_ends_the_session_for_good(
    client: TestClient, session: Session, user: User
) -> None:
    sign_in(client, user.email)
    token = client.cookies[COOKIE]
    response = client.post(LOGOUT)
    assert response.status_code == 204
    assert f'{COOKIE}=""' in response.headers["set-cookie"] or "Max-Age=0" in response.headers["set-cookie"]
    [row] = session_rows(session, user)
    assert row.revoked_at is not None
    # A copy of the old cookie no longer works.
    assert client.get(ME, headers={"Cookie": f"{COOKIE}={token}"}).status_code == 401
    assert audit_actions(session, user) == ["SIGNED_IN", "SIGNED_OUT"]


def test_sign_out_without_a_session_is_harmless(client: TestClient) -> None:
    assert client.post(LOGOUT).status_code == 204


@pytest.mark.parametrize("ending", ["idle", "too old", "revoked"])
def test_an_ended_session_is_refused(
    client: TestClient, session: Session, user: User, ending: str
) -> None:
    sign_in(client, user.email)
    [row] = session_rows(session, user)
    now = datetime.now(UTC)
    if ending == "idle":
        row.last_seen_at = now - timedelta(minutes=31)
    elif ending == "too old":
        row.created_at = now - timedelta(hours=9)
        row.expires_at = now - timedelta(seconds=1)
    else:
        row.revoked_at = now
    session.flush()
    response = client.get(ME)
    assert response.status_code == 401
    assert response.json()["code"] == "UNAUTHENTICATED"


def test_activity_keeps_an_idle_session_alive(
    client: TestClient, session: Session, user: User
) -> None:
    sign_in(client, user.email)
    [row] = session_rows(session, user)
    row.last_seen_at = datetime.now(UTC) - timedelta(minutes=29)
    session.flush()
    assert client.get(ME).status_code == 200
    session.refresh(row)
    assert datetime.now(UTC) - row.last_seen_at < timedelta(minutes=1)


@pytest.mark.parametrize("token", ["", "made-up-token", "x" * 500])
def test_made_up_tokens_are_refused(client: TestClient, token: str) -> None:
    assert client.get(ME, headers={"Cookie": f"{COOKIE}={token}"}).status_code == 401


def test_a_deactivated_user_is_signed_out_at_once(
    client: TestClient, session: Session, user: User
) -> None:
    sign_in(client, user.email)
    user.is_active = False
    session.flush()
    assert client.get(ME).status_code == 401


# --- browser protections ------------------------------------------------------------------------


def test_state_changing_calls_from_other_sites_are_refused(client: TestClient, user: User) -> None:
    body = {"email": user.email, "password": PASSWORD}
    evil = client.post(LOGIN, json=body, headers={"Origin": "https://evil.example"})
    assert evil.status_code == 403 and evil.json()["code"] == "FORBIDDEN"
    # No Origin and no Referer is refused too: a missing header is never permission.
    bare = TestClient(client.app)
    assert bare.post(LOGIN, json=body).status_code == 403
    # Referer from an allowed page is accepted when Origin is absent.
    assert bare.post(LOGIN, json=body, headers={"Referer": "http://localhost:5173/login"}).status_code == 200
    # Same origin as the API itself (for example the /docs page).
    assert bare.post(LOGIN, json=body, headers={"Origin": "http://testserver"}).status_code == 200
    # Reading is not affected.
    assert bare.get("/health").status_code == 200


def test_signed_in_post_from_another_site_is_refused(
    client: TestClient, user: User
) -> None:
    sign_in(client, user.email)
    response = client.post(
        "/api/v1/requests", json={"message": "Need 1 desk"}, headers={"Origin": "https://evil.example"}
    )
    assert response.status_code == 403


def test_security_headers_on_every_answer(client: TestClient) -> None:
    for response in (client.get("/health"), client.get(ME)):
        assert response.headers["x-content-type-options"] == "nosniff"
        assert response.headers["x-frame-options"] == "DENY"
        assert response.headers["referrer-policy"] == "no-referrer"


def test_outside_development_the_cookie_is_secure_and_host_only(
    client: TestClient, user: User, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("APP_ENV", "production")
    get_settings.cache_clear()
    response = sign_in(client, user.email)
    set_cookie = response.headers["set-cookie"]
    assert set_cookie.startswith("__Host-pa_session=")
    assert "Secure" in set_cookie and "HttpOnly" in set_cookie and "Domain" not in set_cookie


# --- demo seed ---------------------------------------------------------------------------------


def test_seed_gives_every_demo_user_the_password_as_a_hash(session: Session) -> None:
    email = f"demo-{uuid.uuid4().hex[:8]}@example.test"
    seed(session, email, password=PASSWORD)
    emails = [email, *(r[0] for r in DEMO_REVIEWERS)]
    users = session.scalars(select(User).where(User.email.in_(emails))).all()
    assert len(users) == len(emails)
    for demo_user in users:
        assert demo_user.password_hash is not None
        assert demo_user.password_hash.startswith("$argon2id$")
        assert PASSWORD not in demo_user.password_hash
        assert verify_password(demo_user.password_hash, PASSWORD)


def test_changing_the_demo_password_ends_open_sessions(
    client: TestClient, session: Session
) -> None:
    email = f"demo-{uuid.uuid4().hex[:8]}@example.test"
    seed(session, email, password=PASSWORD)
    assert sign_in(client, email).status_code == 200
    seed(session, email, password=PASSWORD)  # same password: nothing changes
    assert client.get(ME).status_code == 200
    seed(session, email, password="a different long password")
    assert client.get(ME).status_code == 401
    assert sign_in(client, email, "a different long password").status_code == 200


def test_passwords_shorter_than_twelve_characters_are_not_set() -> None:
    with pytest.raises(ValueError):
        hash_password("short")
