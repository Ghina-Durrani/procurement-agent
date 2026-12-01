"""Sign-in, sign-out and session lookup (D-011).

How it works: a correct email and password create a `user_sessions` row and give the
browser a random token in an HttpOnly cookie. Only the SHA-256 of the token is stored, so a
copy of the table cannot be used to sign in. Every API call looks the token up again, so a
sign-out, an inactive user or company, or an expired session takes effect at once.

Every failed sign-in gives the same message, whatever the reason (unknown email, wrong
password, paused account, no password set), and takes about the same time, so the answer
never tells an attacker which emails have accounts.
"""
import hashlib
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.config import Settings
from app.core.errors import InvalidInput, Unauthenticated
from app.models import AuditEvent, Organization, User, UserSession
from app.models.enums import ActorType
from app.services.auth.passwords import (
    MAX_PASSWORD_LENGTH,
    hash_password,
    needs_rehash,
    new_password_problem,
    spend_verify_time,
    verify_password,
)

SIGN_IN_FAILED = (
    "Email or password is incorrect. After several failed attempts, "
    "sign-in is paused for a few minutes."
)
SIGN_IN_REQUIRED = "Please sign in."
SESSION_ENDED = "Your session has ended. Please sign in again."
SIGNED_OUT_FOR_SAFETY = (
    "Too many wrong passwords. For your safety you have been signed out; "
    "sign-in is paused for a few minutes."
)

# 32 random bytes: far beyond guessing. Cookie values longer than this are refused unread.
_TOKEN_BYTES = 32
_MAX_TOKEN_CHARS = 100
# Refreshing last_seen_at on every call would write to the database on every read.
_TOUCH_AFTER = timedelta(seconds=60)


def session_cookie_name(settings: Settings) -> str:
    # The __Host- prefix makes the browser refuse the cookie unless it is Secure, has no
    # Domain and has Path=/, so no other site or subdomain can set or replace it. It needs
    # HTTPS, so plain-HTTP development uses an ordinary name.
    return "pa_session" if settings.app_env == "development" else "__Host-pa_session"


def cookie_is_secure(settings: Settings) -> bool:
    return settings.app_env != "development"


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _now() -> datetime:
    return datetime.now(UTC)


@dataclass(frozen=True)
class SignIn:
    user: User
    token: str


def _audit(
    db: Session, user: User, action: str, *, by_user: bool, details: dict[str, object]
) -> None:
    db.add(
        AuditEvent(
            organization_id=user.organization_id,
            # A failed attempt has not proven who is typing, so it is recorded as the system's
            # observation about the account, not as the user's own action.
            actor_type=ActorType.USER if by_user else ActorType.SYSTEM,
            actor_user_id=user.id if by_user else None,
            action=action,
            entity_type="user",
            entity_id=user.id,
            details=details,
        )
    )


def create_session(db: Session, user: User, settings: Settings, now: datetime | None = None) -> str:
    """Open a session for a user who has just proven who they are. Returns the cookie token."""
    now = now or _now()
    token = secrets.token_urlsafe(_TOKEN_BYTES)
    db.add(
        UserSession(
            organization_id=user.organization_id,
            user_id=user.id,
            token_hash=_token_hash(token),
            created_at=now,
            last_seen_at=now,
            expires_at=now + timedelta(hours=settings.session_max_hours),
        )
    )
    db.flush()
    return token


def sign_in(db: Session, email: str, password: str, settings: Settings) -> SignIn:
    """Check the password and open a session, or raise Unauthenticated with one fixed message."""
    now = _now()
    email = email.strip().lower()
    # Locking the row keeps the failure counter exact when attempts arrive together.
    user = db.scalars(
        select(User)
        .join(Organization, Organization.id == User.organization_id)
        .where(User.email == email, User.is_active, Organization.is_active)
        .with_for_update(of=User)
    ).one_or_none()

    if user is None or user.password_hash is None or len(password) > MAX_PASSWORD_LENGTH:
        spend_verify_time(password[:MAX_PASSWORD_LENGTH])
        raise Unauthenticated(SIGN_IN_FAILED)

    if user.locked_until is not None and user.locked_until > now:
        # Even the right password is refused while paused; otherwise guessing could go on.
        spend_verify_time(password)
        _audit(db, user, "SIGN_IN_REFUSED_LOCKED", by_user=False, details={})
        db.commit()
        raise Unauthenticated(SIGN_IN_FAILED)

    if not verify_password(user.password_hash, password):
        user.failed_login_count += 1
        details: dict[str, object] = {"failed_attempts": user.failed_login_count}
        if user.failed_login_count >= settings.login_max_failures:
            user.locked_until = now + timedelta(minutes=settings.login_lock_minutes)
            user.failed_login_count = 0
            details["paused_until"] = user.locked_until.isoformat()
        _audit(db, user, "SIGN_IN_FAILED", by_user=False, details=details)
        db.commit()
        raise Unauthenticated(SIGN_IN_FAILED)

    user.failed_login_count = 0
    user.locked_until = None
    if needs_rehash(user.password_hash):
        user.password_hash = hash_password(password)
    token = create_session(db, user, settings, now)
    _audit(db, user, "SIGNED_IN", by_user=True, details={})
    db.commit()
    db.refresh(user)
    return SignIn(user=user, token=token)


def user_for_token(db: Session, token: str | None, settings: Settings) -> User | None:
    """The user a cookie token belongs to, or None if the session is unknown or has ended."""
    if not token or len(token) > _MAX_TOKEN_CHARS:
        return None
    now = _now()
    row = db.execute(
        select(UserSession, User)
        .join(
            User,
            (User.id == UserSession.user_id)
            & (User.organization_id == UserSession.organization_id),
        )
        .join(Organization, Organization.id == User.organization_id)
        .where(
            UserSession.token_hash == _token_hash(token),
            UserSession.revoked_at.is_(None),
            UserSession.expires_at > now,
            UserSession.last_seen_at > now - timedelta(minutes=settings.session_idle_minutes),
            User.is_active,
            Organization.is_active,
        )
    ).one_or_none()
    if row is None:
        return None
    session_row, user = row
    if now - session_row.last_seen_at > _TOUCH_AFTER:
        session_row.last_seen_at = now
        db.commit()
    return user


def sign_out(db: Session, token: str | None, settings: Settings) -> None:
    """End the session of this token, if it is still open. Unknown tokens are ignored."""
    user = user_for_token(db, token, settings)
    if user is None or token is None:
        return
    db.execute(
        update(UserSession)
        .where(UserSession.token_hash == _token_hash(token), UserSession.revoked_at.is_(None))
        .values(revoked_at=_now())
    )
    _audit(db, user, "SIGNED_OUT", by_user=True, details={})
    db.commit()


def change_password(
    db: Session, user: User, current_password: str, new_password: str, settings: Settings
) -> str:
    """Change a signed-in user's own password. Returns the token of their new session.

    The current password is asked again, so someone at an unlocked screen cannot take the
    account over. Wrong current passwords count toward the same pause as sign-in, and reaching
    the limit also ends every session: whoever is guessing is signed out. On success every
    other session ends and this browser gets a fresh session (D-011).
    """
    now = _now()
    user = db.scalars(select(User).where(User.id == user.id).with_for_update()).one()

    if user.locked_until is not None and user.locked_until > now:
        spend_verify_time(current_password)
        raise InvalidInput(
            "Some fields are not valid.",
            {"current_password": "Too many wrong passwords. Try again in a few minutes."},
        )

    if user.password_hash is None or not verify_password(user.password_hash, current_password):
        user.failed_login_count += 1
        details: dict[str, object] = {"failed_attempts": user.failed_login_count}
        if user.failed_login_count >= settings.login_max_failures:
            user.locked_until = now + timedelta(minutes=settings.login_lock_minutes)
            user.failed_login_count = 0
            details["paused_until"] = user.locked_until.isoformat()
            revoke_all_sessions(db, user)
            _audit(db, user, "PASSWORD_CHANGE_FAILED", by_user=True, details=details)
            db.commit()
            raise Unauthenticated(SIGNED_OUT_FOR_SAFETY)
        _audit(db, user, "PASSWORD_CHANGE_FAILED", by_user=True, details=details)
        db.commit()
        raise InvalidInput(
            "Some fields are not valid.",
            {"current_password": "The current password is not correct."},
        )

    problem = new_password_problem(new_password, user.email)
    if problem is None and verify_password(user.password_hash, new_password):
        problem = "Choose a password different from your current one."
    if problem is not None:
        raise InvalidInput("Some fields are not valid.", {"new_password": problem})

    user.password_hash = hash_password(new_password)
    user.failed_login_count = 0
    user.locked_until = None
    revoke_all_sessions(db, user)
    token = create_session(db, user, settings, now)
    _audit(db, user, "PASSWORD_CHANGED", by_user=True, details={})
    db.commit()
    return token


def revoke_all_sessions(db: Session, user: User) -> None:
    """End every open session of a user, for example after a password change."""
    db.execute(
        update(UserSession)
        .where(UserSession.user_id == user.id, UserSession.revoked_at.is_(None))
        .values(revoked_at=_now())
    )
