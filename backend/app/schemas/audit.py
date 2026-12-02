"""API shapes for the audit trail (D-069). Read only; events are never edited."""
import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, field_serializer

from app.schemas.requests import _utc
from app.services.audit.history import HistoryEntry, LogEntry


class HistoryEntryRead(BaseModel):
    at: datetime
    actor: str
    action: str
    summary: str
    status_after: str | None
    # Recorded details (rule IDs, roles, sizes); null for the requester's own view.
    details: dict[str, Any] | None

    @field_serializer("at")
    def _at(self, value: datetime) -> str:
        return _utc(value)

    @classmethod
    def from_entry(cls, entry: HistoryEntry) -> "HistoryEntryRead":
        return cls(
            at=entry.at,
            actor=entry.actor,
            action=entry.action,
            summary=entry.summary,
            status_after=entry.status_after,
            details=entry.details,
        )


class RequestHistory(BaseModel):
    items: list[HistoryEntryRead]


class AuditLogEntryRead(HistoryEntryRead):
    id: int
    entity_type: str
    entity_id: uuid.UUID | None

    @classmethod
    def from_log(cls, log: LogEntry) -> "AuditLogEntryRead":
        return cls(
            **HistoryEntryRead.from_entry(log.entry).model_dump(),
            id=log.id,
            entity_type=log.entity_type,
            entity_id=log.entity_id,
        )


class AuditLog(BaseModel):
    items: list[AuditLogEntryRead]
    total: int
