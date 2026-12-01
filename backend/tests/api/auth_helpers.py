"""Sign-in helpers for API tests (D-011): real session rows, real cookies, nothing mocked.

Kept out of conftest.py because pytest loads conftest under its own module name; a test
file importing from it would get a second copy, with its own empty registry below.
"""
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import User
from app.services.auth.service import create_session, session_cookie_name

# The current test's database session, set by an autouse fixture in conftest.py.
ACTIVE_DB: list[Session] = []


def session_cookie_for(session: Session, user: User) -> tuple[str, str]:
    """Open a real sign-in session for a user, as a correct password would. (name, token)."""
    settings = get_settings()
    return session_cookie_name(settings), create_session(session, user, settings)


def headers_as(email: str | None) -> dict[str, str]:
    """Headers that act as the user with this email for one call, through a real session.

    None means no extra header (the client's cookie jar decides). An explicit Cookie header
    wins over the jar. An email with no account gets a token that was never issued.
    """
    if email is None:
        return {}
    db = ACTIVE_DB[0]
    name = session_cookie_name(get_settings())
    user = db.scalars(select(User).where(User.email == email.strip().lower())).one_or_none()
    if user is None:
        return {"Cookie": f"{name}={'x' * 43}"}
    _, token = session_cookie_for(db, user)
    return {"Cookie": f"{name}={token}"}
