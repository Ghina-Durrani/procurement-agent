"""Reading the audit trail (D-069). Events are written elsewhere and never changed here.

Two views:
- One request's history, for its requester (fixed plain sentences, no internal details) and
  for reviewers of the same company (also the recorded details: rule IDs, outcomes, roles).
- The company's audit log (every event, including sign-ins), for auditors only: the
  procurement officer role and the most senior approver role in the company's settings.
  Sign-in records of colleagues are personal data, so not every reviewer gets them.
Every query is scoped to the user's own organization. The audit table holds no passwords,
request texts or answers (only their sizes), so details can be shown as recorded.
"""
import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session, aliased

from app.core.errors import Forbidden, NotFound
from app.models import Approval, AuditEvent, ProcurementRequest, User
from app.services.intake import company_facts
from app.services.intake.visibility import is_reviewer
from app.services.review.roles import management_ladder, roles_user_can_decide

REQUEST_ENTITY = "procurement_request"

# Fixed sentences for each recorded action; never built from recorded text.
_SUMMARY: dict[str, str] = {
    "REQUEST_RECEIVED": "Request submitted.",
    "EXTRACTION_COMPLETED": "The system read the request.",
    "POLICY_EVALUATED": "Company rules were checked.",
    "CLARIFICATION_ASKED": "The system asked for more details.",
    "CLARIFICATION_ANSWERED": "The requester answered the questions.",
    "MORE_DETAILS_REQUESTED": "A reviewer asked for more details.",
    "REVIEW_DECIDED": "A reviewer made a decision.",
    "REVIEW_DECISION_REFUSED": "A review action was refused.",
    "REQUEST_WITHDRAWN": "The requester withdrew the request.",
    "SIGNED_IN": "Signed in.",
    "SIGNED_OUT": "Signed out.",
    "SIGN_IN_FAILED": "A sign-in attempt failed.",
    "SIGN_IN_REFUSED_LOCKED": "A sign-in was refused while sign-in was paused.",
    "PASSWORD_CHANGED": "Password changed.",
    "PASSWORD_CHANGE_FAILED": "A password change failed (wrong current password).",
}
# About other people's actions on the request; the requester does not need them.
_REVIEWER_ONLY = frozenset({"REVIEW_DECISION_REFUSED"})


def summary_of(action: str, details: dict[str, Any]) -> str:
    if action == "REVIEW_DECIDED":
        decision = details.get("decision")
        if decision == "APPROVED":
            return "A reviewer approved it."
        if decision == "REJECTED":
            return "A reviewer rejected it."
    return _SUMMARY.get(action, "Recorded event.")


@dataclass(frozen=True)
class HistoryEntry:
    at: datetime
    actor: str  # a person's name, or "System"
    action: str
    summary: str
    status_after: str | None  # the request status after the event, when it changed
    details: dict[str, Any] | None  # reviewers and auditors only


def _entry(event: AuditEvent, actor: User | None, full: bool) -> HistoryEntry:
    details = dict(event.details or {})
    return HistoryEntry(
        at=event.created_at,
        actor=actor.full_name if actor is not None else "System",
        action=event.action,
        summary=summary_of(event.action, details),
        status_after=details.get("to_status") if isinstance(details.get("to_status"), str) else None,
        details=details if full else None,
    )


def request_history(db: Session, user: User, request_id: uuid.UUID) -> list[HistoryEntry]:
    """The history of one request, oldest first. 404 unless the user may see that request."""
    request = db.scalars(
        select(ProcurementRequest).where(
            ProcurementRequest.id == request_id,
            ProcurementRequest.organization_id == user.organization_id,
        )
    ).one_or_none()
    if request is None or not may_see_request(db, user, request):
        raise NotFound("Request not found.")
    reviewer = is_reviewer(db, user)
    actor = aliased(User)
    rows = db.execute(
        select(AuditEvent, actor)
        .outerjoin(
            actor,
            (actor.id == AuditEvent.actor_user_id)
            & (actor.organization_id == AuditEvent.organization_id),
        )
        .where(
            AuditEvent.organization_id == user.organization_id,
            AuditEvent.entity_type == REQUEST_ENTITY,
            AuditEvent.entity_id == request.id,
        )
        .order_by(AuditEvent.created_at, AuditEvent.id)
    ).all()
    return [
        _entry(event, who, reviewer)
        for event, who in rows
        if reviewer or event.action not in _REVIEWER_ONLY
    ]


def auditor_roles(db: Session, user: User) -> set[str]:
    policy = company_facts.active_policy(db, user.organization_id)
    if policy is None:
        return set()  # fail closed: no settings, no auditors
    config, _ = policy
    roles = {config.procurement_officer_role.strip().upper()}
    ladder = management_ladder(config)
    if ladder:
        roles.add(ladder[-1])
    return roles


def is_auditor(db: Session, user: User) -> bool:
    return user.role.strip().upper() in auditor_roles(db, user)


def may_see_request(db: Session, user: User, request: ProcurementRequest) -> bool:
    """Least privilege (manual test round 5, 2026-12-06): who may read one request.

    The requester; an auditor; a reviewer whose role can decide one of its review items
    (the management ladder counts); or a reviewer who already acted on it (decided, asked a
    question). Not every reviewer of the company: a finance approver does not see a manager's
    item about books. Other companies never.
    """
    if request.organization_id != user.organization_id:
        return False
    if request.requester_id == user.id:
        return True
    if not is_reviewer(db, user):
        return False
    if is_auditor(db, user):
        return True
    policy = company_facts.active_policy(db, user.organization_id)
    allowed = roles_user_can_decide(user.role, policy[0] if policy else None)
    for_my_role = db.scalar(
        select(Approval.id)
        .where(
            Approval.organization_id == request.organization_id,
            Approval.request_id == request.id,
            func.upper(Approval.required_role).in_(allowed),
        )
        .limit(1)
    )
    if for_my_role is not None:
        return True
    acted = db.scalar(
        select(AuditEvent.id)
        .where(
            AuditEvent.organization_id == request.organization_id,
            AuditEvent.entity_id == request.id,
            AuditEvent.actor_user_id == user.id,
        )
        .limit(1)
    )
    return acted is not None


@dataclass(frozen=True)
class LogEntry:
    id: int
    entry: HistoryEntry
    entity_type: str
    entity_id: uuid.UUID | None


def company_log(
    db: Session, user: User, limit: int, offset: int, action: str | None = None
) -> tuple[list[LogEntry], int]:
    """Every audit event of the user's company, newest first. Auditors only (403)."""
    if not is_auditor(db, user):
        raise Forbidden("Only auditors can see the company audit log.")
    actor = aliased(User)
    conditions = [AuditEvent.organization_id == user.organization_id]
    if action:
        conditions.append(AuditEvent.action == action)
    total = db.scalar(select(func.count()).select_from(AuditEvent).where(*conditions)) or 0
    rows = db.execute(
        select(AuditEvent, actor)
        .outerjoin(
            actor,
            (actor.id == AuditEvent.actor_user_id)
            & (actor.organization_id == AuditEvent.organization_id),
        )
        .where(*conditions)
        .order_by(AuditEvent.created_at.desc(), AuditEvent.id.desc())
        .limit(limit)
        .offset(offset)
    ).all()
    items = [
        LogEntry(event.id, _entry(event, who, full=True), event.entity_type, event.entity_id)
        for event, who in rows
    ]
    return items, total
