"""Who uses the system: organizations (the tenants) and their users."""
import uuid
from datetime import datetime

import sqlalchemy as sa
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, created_at_col, updated_at_col, uuid_pk


class Organization(Base):
    __tablename__ = "organizations"

    id: Mapped[uuid.UUID] = uuid_pk()
    name: Mapped[str] = mapped_column(sa.String(200), unique=True)
    is_active: Mapped[bool] = mapped_column(default=True, server_default=sa.true())
    created_at: Mapped[datetime] = created_at_col()
    updated_at: Mapped[datetime] = updated_at_col()


class User(Base):
    """A person who signs in with email and password (D-011)."""

    __tablename__ = "users"

    id: Mapped[uuid.UUID] = uuid_pk()
    organization_id: Mapped[uuid.UUID] = mapped_column(
        sa.ForeignKey("organizations.id"), index=True
    )
    email: Mapped[str] = mapped_column(sa.String(320), unique=True)
    full_name: Mapped[str] = mapped_column(sa.String(200))
    # Plain text such as "Manager". It must equal a role name used in the organization's
    # PolicyConfig, because the policy engine returns role names as text.
    role: Mapped[str] = mapped_column(sa.String(50))
    is_active: Mapped[bool] = mapped_column(default=True, server_default=sa.true())
    # Argon2id hash (D-011); never the password itself. NULL means the user cannot sign in.
    password_hash: Mapped[str | None] = mapped_column(sa.String(255))
    # Wrong passwords in a row; at the limit, sign-in is paused until locked_until.
    failed_login_count: Mapped[int] = mapped_column(default=0, server_default="0")
    locked_until: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))
    created_at: Mapped[datetime] = created_at_col()
    updated_at: Mapped[datetime] = updated_at_col()

    __table_args__ = (
        # Lets other tables use "same organization" foreign keys (see same_org_fk).
        sa.UniqueConstraint("organization_id", "id", name="uq_users_org_id_id"),
        sa.CheckConstraint("email = lower(email)", name="email_lowercase"),
        sa.CheckConstraint("length(trim(role)) > 0", name="role_not_blank"),
        sa.CheckConstraint("failed_login_count >= 0", name="failed_login_count_non_negative"),
    )


class UserSession(Base):
    """One signed-in browser (D-011). The cookie holds a random token; only its hash is kept.

    A session ends when it is revoked (sign-out), idle for too long, or past its maximum age.
    Rows are kept after they end, as a record of sign-ins.
    """

    __tablename__ = "user_sessions"

    id: Mapped[uuid.UUID] = uuid_pk()
    organization_id: Mapped[uuid.UUID] = mapped_column(sa.ForeignKey("organizations.id"))
    user_id: Mapped[uuid.UUID] = mapped_column()
    # SHA-256 of the cookie token, hex. A leaked table gives no usable cookie.
    token_hash: Mapped[str] = mapped_column(sa.String(64), unique=True)
    created_at: Mapped[datetime] = created_at_col()
    last_seen_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), server_default=sa.func.now()
    )
    expires_at: Mapped[datetime] = mapped_column(sa.DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))

    __table_args__ = (
        sa.ForeignKeyConstraint(
            ["organization_id", "user_id"],
            ["users.organization_id", "users.id"],
            name="fk_user_sessions_user_same_org",
        ),
        sa.CheckConstraint("length(token_hash) = 64", name="token_hash_length"),
        sa.CheckConstraint("expires_at > created_at", name="expires_after_created"),
        sa.Index("ix_user_sessions_user", "user_id"),
    )
