"""Thin router for the audit trail (D-069): one request's history, and the company log."""
import uuid
from typing import Annotated

from fastapi import APIRouter, Query

from app.api.deps import CurrentUser, DbSession
from app.schemas.audit import AuditLog, AuditLogEntryRead, HistoryEntryRead, RequestHistory
from app.services.audit.history import company_log, request_history

router = APIRouter(tags=["audit"])


@router.get("/requests/{request_id}/history", response_model=RequestHistory)
def read_request_history(request_id: uuid.UUID, db: DbSession, user: CurrentUser) -> RequestHistory:
    """What happened to a request, oldest first: its requester, or a reviewer of the company."""
    return RequestHistory(
        items=[HistoryEntryRead.from_entry(e) for e in request_history(db, user, request_id)]
    )


@router.get("/audit", response_model=AuditLog)
def read_company_log(
    db: DbSession,
    user: CurrentUser,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
    action: Annotated[str | None, Query(max_length=100, pattern=r"^[A-Z_]+$")] = None,
) -> AuditLog:
    """Every recorded event of the company, newest first. Auditors only."""
    items, total = company_log(db, user, limit, offset, action)
    return AuditLog(items=[AuditLogEntryRead.from_log(item) for item in items], total=total)
