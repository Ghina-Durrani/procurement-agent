"""Password hashing with Argon2id (D-011).

Argon2id is the algorithm OWASP recommends first. The library's defaults follow RFC 9106's
low-memory profile (3 passes, 64 MiB, 4 lanes), and every hash carries its own salt and
parameters, so stronger settings later only need `needs_rehash` at the next sign-in.
"""
from functools import lru_cache

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from app.services.auth.common_passwords import is_common

# Long passphrases are encouraged; the upper limit stops very large inputs from being used
# to make the server hash megabytes of text.
MIN_PASSWORD_LENGTH = 12
MAX_PASSWORD_LENGTH = 128

_hasher = PasswordHasher()


def hash_password(password: str) -> str:
    if not MIN_PASSWORD_LENGTH <= len(password) <= MAX_PASSWORD_LENGTH:
        raise ValueError(
            f"A password must be {MIN_PASSWORD_LENGTH} to {MAX_PASSWORD_LENGTH} characters long."
        )
    return _hasher.hash(password)


def new_password_problem(password: str, email: str) -> str | None:
    """Why a chosen password is not acceptable, in plain words, or None when it is fine.

    Rules from NIST SP 800-63B and OWASP: a minimum length, a generous maximum, no password
    from a common-password list, and nothing built from the account's own email. No forced
    mix of character types: length matters more, and such rules lead to predictable choices.
    """
    if len(password) < MIN_PASSWORD_LENGTH:
        return f"Use at least {MIN_PASSWORD_LENGTH} characters."
    if len(password) > MAX_PASSWORD_LENGTH:
        return f"Use at most {MAX_PASSWORD_LENGTH} characters."
    if is_common(password):
        return "This password is too common. Choose something harder to guess."
    local_part = email.split("@", 1)[0].lower()
    if len(local_part) >= 4 and local_part in password.lower():
        return "Do not use your email address in your password."
    return None


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except (VerificationError, InvalidHashError):
        return False


def needs_rehash(password_hash: str) -> bool:
    return _hasher.check_needs_rehash(password_hash)


@lru_cache
def _dummy_hash() -> str:
    return _hasher.hash("not-a-real-password-only-for-timing")


def spend_verify_time(password: str) -> None:
    """Do the same work as a real check, so an unknown email answers as slowly as a known one.

    Without it, a fast answer would tell an attacker that an email has no account.
    """
    verify_password(_dummy_hash(), password)
