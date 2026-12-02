"""Sign in, sign out, change password, and who am I (D-011). Thin router; rules in services/auth."""
from fastapi import APIRouter, Request, Response, status
from sqlalchemy.orm import Session

from app.api.deps import CurrentUser, DbSession
from app.config import Settings, get_settings
from app.models import User
from app.schemas.auth import ChangePasswordRequest, CurrentUserRead, SignInRequest
from app.services.auth.service import (
    change_password,
    cookie_is_secure,
    session_cookie_name,
    sign_in,
    sign_out,
)
from app.services.audit.history import is_auditor
from app.services.intake.visibility import is_reviewer

router = APIRouter(tags=["auth"])


def _read(db: Session, user: User) -> CurrentUserRead:
    # can_review and can_audit are UX hints for showing pages; the server checks every call.
    return CurrentUserRead(
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        can_review=is_reviewer(db, user),
        can_audit=is_auditor(db, user),
    )


def _no_store(response: Response) -> None:
    # Answers about who is signed in must never be cached by the browser or a proxy.
    response.headers["Cache-Control"] = "no-store"


def _set_session_cookie(response: Response, token: str, settings: Settings) -> None:
    response.set_cookie(
        session_cookie_name(settings),
        token,
        # No max_age or expires: a browser-session cookie, gone when the browser closes, as
        # in banking and office systems (D-011 (10)). The server still ends the session after
        # SESSION_IDLE_MINUTES idle or SESSION_MAX_HOURS, whatever the browser does.
        path="/",
        # JavaScript cannot read it (XSS cannot steal it); sent only over HTTPS outside
        # development; never sent with requests started by other sites (CSRF).
        httponly=True,
        secure=cookie_is_secure(settings),
        samesite="strict",
    )


@router.post("/auth/login", response_model=CurrentUserRead)
def login(body: SignInRequest, db: DbSession, response: Response) -> CurrentUserRead:
    settings = get_settings()
    result = sign_in(db, body.email, body.password, settings)
    _set_session_cookie(response, result.token, settings)
    _no_store(response)
    return _read(db, result.user)


@router.post("/auth/password", status_code=status.HTTP_204_NO_CONTENT)
def password(
    body: ChangePasswordRequest, user: CurrentUser, db: DbSession, response: Response
) -> None:
    # Every other session ends; this browser continues with a fresh one.
    settings = get_settings()
    token = change_password(db, user, body.current_password, body.new_password, settings)
    _set_session_cookie(response, token, settings)
    _no_store(response)


@router.post("/auth/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(request: Request, db: DbSession, response: Response) -> None:
    # Works even when the session has already ended, so the browser can always clear it.
    settings = get_settings()
    name = session_cookie_name(settings)
    sign_out(db, request.cookies.get(name), settings)
    response.delete_cookie(
        name, path="/", httponly=True, secure=cookie_is_secure(settings), samesite="strict"
    )
    _no_store(response)


@router.get("/me", response_model=CurrentUserRead)
def me(user: CurrentUser, db: DbSession, response: Response) -> CurrentUserRead:
    _no_store(response)
    return _read(db, user)
