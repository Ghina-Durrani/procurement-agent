"""API shapes for sign-in and the signed-in user (D-011). Never includes a password or hash."""
from pydantic import BaseModel, ConfigDict, Field

from app.services.auth.passwords import MAX_PASSWORD_LENGTH


class SignInRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: str = Field(min_length=3, max_length=320)
    # No minimum beyond one character here: the rules for a new password apply when it is
    # set; at sign-in a short value is simply wrong. The maximum stops huge inputs.
    password: str = Field(min_length=1, max_length=MAX_PASSWORD_LENGTH)


class ChangePasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    current_password: str = Field(min_length=1, max_length=MAX_PASSWORD_LENGTH)
    # Only the size limit here; the service checks the rules and explains them in words.
    new_password: str = Field(min_length=1, max_length=MAX_PASSWORD_LENGTH)


class CurrentUserRead(BaseModel):
    email: str
    full_name: str
    role: str
    # True when the user's role reviews requests in their company (D-067). UX only.
    can_review: bool = False
    # True for the company's auditors: procurement officer and most senior approver (D-069).
    can_audit: bool = False
