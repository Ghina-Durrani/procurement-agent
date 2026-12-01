"""Shared FastAPI dependencies: database session and the signed-in user.

`get_current_user` reads the session cookie set at sign-in (D-011) and loads its user again
on every call, so sign-out, an inactive user or company, or an expired session take effect
at once. It replaced the development stand-in (D-058) and the user switcher header (D-065)
without changing any endpoint: endpoints and services only ever see a `User`, and take the
organization from it, never from the client.
"""
from collections.abc import Iterator
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core.errors import Unauthenticated
from app.db.session import get_db
from app.models import User
from app.services.auth.service import (
    SESSION_ENDED,
    SIGN_IN_REQUIRED,
    session_cookie_name,
    user_for_token,
)
from app.services.intake.llm import IntakeLLM, build_intake_llm


def db_session() -> Iterator[Session]:
    # A separate name lets tests swap the session without touching app.db.session.
    yield from get_db()


DbSession = Annotated[Session, Depends(db_session)]


def get_current_user(request: Request, db: DbSession) -> User:
    settings = get_settings()
    token = request.cookies.get(session_cookie_name(settings))
    if not token:
        raise Unauthenticated(SIGN_IN_REQUIRED)
    user = user_for_token(db, token, settings)
    if user is None:
        raise Unauthenticated(SESSION_ENDED)
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def get_intake_llm() -> IntakeLLM:
    # One place picks fake or live (EXTRACTION_MODE, D-059); tests replace this dependency.
    return build_intake_llm()


IntakeAI = Annotated[IntakeLLM, Depends(get_intake_llm)]
