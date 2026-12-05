"""The review queue and review decisions (D-065).

Flow:
1. When a request goes to AWAITING_APPROVAL or NEEDS_VERIFICATION, one PENDING approval is
   opened per role the policy engine asked for (`open_approvals`). If it named none (for
   example the fail-closed POL-900), a Procurement Officer reviews it.
2. A reviewer sees the pending items their role may decide (`queue_for`), in their own
   organization only, never their own requests (they could not decide them anyway).
3. A decision (`decide`) is checked on the server every time: same organization, a role that
   may decide it (roles.py), still pending, still the request's current review, and POL-009
   from the policy engine (nobody decides their own request). Rows are locked, so two people
   clicking at once cannot both count.
4. One rejection rejects the request. When every required role has approved, the request is
   approved for its estimated amount.

Approve is refused when the request has no reliable reading (NEEDS_VERIFICATION) or still
lacks required details (POL-001): approving would clear a purchase nobody can describe. The
reviewer rejects with a comment and the employee sends a clear request.
"""
import uuid
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import Conflict, Forbidden, NotFound
from app.models import (
    Approval,
    AuditEvent,
    Clarification,
    PolicyEvaluation,
    ProcurementRequest,
    User,
)
from app.models.enums import ActorType, ApprovalDecision, RequestStatus
from app.policy import Checkpoint, PolicyInput, PolicyOutcome, evaluate
from app.services.intake import company_facts

from app.services.intake.clarification import (
    MAX_REVIEWER_QUESTIONS,
    REVIEWER_QUESTION_FIELD,
    reviewer_questions_used,
    rounds_of,
)

from .roles import roles_user_can_decide

# Used when the settings cannot be read: someone must still look at the request.
FALLBACK_REVIEWER_ROLE = "PROCUREMENT_OFFICER"

UNDER_REVIEW = (RequestStatus.AWAITING_APPROVAL, RequestStatus.NEEDS_VERIFICATION)


def reviewer_roles(
    status: RequestStatus, required_roles: list[str], procurement_role: str
) -> list[str]:
    """Which roles must review a request that a person has to look at."""
    if status is RequestStatus.NEEDS_VERIFICATION:
        return [procurement_role]  # nothing reliable was read: a procurement check, not an amount
    roles = [role.strip().upper() for role in required_roles if role and role.strip()]
    return list(dict.fromkeys(roles)) or [procurement_role]


def open_approvals(
    db: Session, request: ProcurementRequest, evaluation_id: uuid.UUID, roles: list[str]
) -> None:
    for role in roles:
        db.add(
            Approval(
                organization_id=request.organization_id,
                request_id=request.id,
                policy_evaluation_id=evaluation_id,
                required_role=role,
            )
        )


def approve_refusal(request: ProcurementRequest, evaluation: PolicyEvaluation | None) -> str | None:
    """Why Approve is not allowed for this request, or None when it is."""
    if request.status is RequestStatus.NEEDS_VERIFICATION:
        return "The system could not read this request reliably; it can only be rejected."
    rules = {rule.get("rule_id") for rule in (evaluation.triggered_rules if evaluation else [])}
    if "POL-001" in rules:
        return "Required details are still missing; it can only be rejected."
    return None


@dataclass
class QueueItem:
    approval: Approval
    request: ProcurementRequest
    evaluation: PolicyEvaluation
    requester: User
    reviewer_questions_left: int = MAX_REVIEWER_QUESTIONS
    # Every question and answer so far, so the reviewer decides with the whole exchange.
    rounds: list[Clarification] = field(default_factory=list)

    @property
    def waiting_for_requester(self) -> bool:
        """A reviewer asked a question and the requester has not answered yet (R3-12)."""
        return self.request.status is RequestStatus.NEEDS_CLARIFICATION


def queue_for(db: Session, user: User) -> list[QueueItem]:
    """Pending items this user may decide, oldest request first, own organization only."""
    policy = company_facts.active_policy(db, user.organization_id)
    allowed = roles_user_can_decide(user.role, policy[0] if policy else None)
    rows = db.execute(
        select(Approval, ProcurementRequest, PolicyEvaluation, User)
        .join(
            ProcurementRequest,
            (ProcurementRequest.id == Approval.request_id)
            & (ProcurementRequest.organization_id == Approval.organization_id),
        )
        .join(PolicyEvaluation, PolicyEvaluation.id == Approval.policy_evaluation_id)
        .join(User, User.id == ProcurementRequest.requester_id)
        .where(
            Approval.organization_id == user.organization_id,
            Approval.decision == ApprovalDecision.PENDING,
            func.upper(Approval.required_role).in_(allowed),
            # Also a request waiting for the answer to a reviewer's question, so it stays in
            # sight (R3-12); decide() still refuses it until the answer is in.
            ProcurementRequest.status.in_((*UNDER_REVIEW, RequestStatus.NEEDS_CLARIFICATION)),
            # Own requests are hidden; POL-009 below still refuses a decision sent directly.
            ProcurementRequest.requester_id != user.id,
        )
        .order_by(ProcurementRequest.submitted_at, Approval.required_role)
    ).all()
    items = [QueueItem(*row) for row in rows]
    # Only the request's current review: an older one is replaced when it is evaluated again.
    current = [item for item in items if _is_current(db, item.request, item.evaluation)]
    for item in current:  # a UX hint; request_more_details checks again
        item.rounds = rounds_of(db, item.request)
        used = reviewer_questions_used(item.rounds)
        item.reviewer_questions_left = max(0, MAX_REVIEWER_QUESTIONS - used)
    return current


def _latest_intake(db: Session, request: ProcurementRequest) -> PolicyEvaluation | None:
    return db.scalars(
        select(PolicyEvaluation)
        .where(
            PolicyEvaluation.organization_id == request.organization_id,
            PolicyEvaluation.request_id == request.id,
            PolicyEvaluation.checkpoint == Checkpoint.INTAKE,
        )
        .order_by(PolicyEvaluation.created_at.desc(), PolicyEvaluation.id.desc())
        .limit(1)
    ).one_or_none()


def _is_current(db: Session, request: ProcurementRequest, evaluation: PolicyEvaluation) -> bool:
    latest = _latest_intake(db, request)
    return latest is not None and latest.id == evaluation.id


def approvals_of(db: Session, request: ProcurementRequest) -> list[tuple[Approval, User | None]]:
    """Every approval of a request with the person who decided it, oldest first."""
    rows = db.execute(
        select(Approval, User)
        .outerjoin(User, User.id == Approval.decided_by_user_id)
        .where(
            Approval.organization_id == request.organization_id,
            Approval.request_id == request.id,
        )
        .order_by(Approval.created_at, Approval.required_role)
    ).all()
    return [(approval, decider) for approval, decider in rows]


@dataclass
class CheckedItem:
    approval: Approval
    request: ProcurementRequest
    evaluation: PolicyEvaluation


def _check_reviewer_action(
    db: Session,
    user: User,
    approval_id: uuid.UUID,
    action: str,
    before_policy: Callable[[ProcurementRequest, PolicyEvaluation], None] | None = None,
) -> CheckedItem:
    """Every server-side check a reviewer's action on one item needs, rows locked.

    Same organization (404), role (403), still pending (409), still the request's current
    review (409), then POL-009 through the policy engine at the APPROVAL checkpoint, saved
    either way; a refused attempt is audited.
    """
    approval = db.scalars(
        select(Approval)
        .where(Approval.id == approval_id, Approval.organization_id == user.organization_id)
        .with_for_update()
    ).one_or_none()
    if approval is None:
        raise NotFound("Review item not found.")
    request = db.scalars(
        select(ProcurementRequest)
        .where(
            ProcurementRequest.id == approval.request_id,
            ProcurementRequest.organization_id == user.organization_id,
        )
        .with_for_update()
    ).one()

    policy = company_facts.active_policy(db, user.organization_id)
    config = policy[0] if policy else None
    if approval.required_role.strip().upper() not in roles_user_can_decide(user.role, config):
        raise Forbidden("Your role cannot decide this item.")
    if approval.decision is not ApprovalDecision.PENDING:
        raise Conflict("This item was already decided.")
    evaluation = _latest_intake(db, request)
    if request.status not in UNDER_REVIEW or evaluation is None or evaluation.id != approval.policy_evaluation_id:
        raise Conflict("This request is no longer waiting for this review.")
    if before_policy is not None:
        before_policy(request, evaluation)

    # POL-009 from the policy engine, the only place that decides policy. Saved either way.
    check_input = PolicyInput(
        request_id=request.id,
        organization_id=request.organization_id,
        checkpoint=Checkpoint.APPROVAL,
        requester_user_id=request.requester_id,
        acting_user_id=user.id,
        submitted_at=request.submitted_at,
    )
    check = evaluate(check_input, config)
    db.add(
        PolicyEvaluation(
            organization_id=request.organization_id,
            request_id=request.id,
            checkpoint=Checkpoint.APPROVAL,
            outcome=check.outcome,
            triggered_rules=[rule.model_dump(mode="json") for rule in check.triggered_rules],
            required_approver_roles=list(check.required_approver_roles),
            policy_version=check.policy_version,
            policy_config_id=policy[1] if policy else None,
            input_snapshot=check_input.model_dump(mode="json"),
            created_at=func.clock_timestamp(),
        )
    )
    if check.outcome is not PolicyOutcome.CONTINUE:
        _audit(
            db,
            request,
            user,
            "REVIEW_DECISION_REFUSED",
            {
                "approval_id": str(approval.id),
                "action": action,
                "rules": sorted(set(check.triggered_rule_ids)),
            },
        )
        db.commit()  # the refused attempt stays on record
        if "POL-009" in check.triggered_rule_ids:
            # The engine's reason speaks of approving; every review action is refused alike.
            if action in (ApprovalDecision.APPROVED.value, ApprovalDecision.REJECTED.value):
                raise Forbidden("You cannot approve or reject your own request.")
            raise Forbidden("You cannot review your own request.")
        reasons = " ".join(rule.reason for rule in check.triggered_rules)
        raise Forbidden(reasons or "This decision is not allowed.")
    return CheckedItem(approval, request, evaluation)


def decide(
    db: Session,
    user: User,
    approval_id: uuid.UUID,
    decision: ApprovalDecision,
    comment: str | None,
) -> ProcurementRequest:
    """Record one reviewer's decision after every server-side check."""
    def approve_allowed(request: ProcurementRequest, evaluation: PolicyEvaluation) -> None:
        if decision is ApprovalDecision.APPROVED:
            refusal = approve_refusal(request, evaluation)
            if refusal:
                raise Conflict(refusal)

    checked = _check_reviewer_action(db, user, approval_id, decision.value, approve_allowed)
    approval, request = checked.approval, checked.request

    now = datetime.now(UTC)
    approval.decision = decision
    approval.decided_by_user_id = user.id
    approval.decided_at = now
    approval.comment = comment
    if decision is ApprovalDecision.APPROVED:
        approval.approved_amount = request.estimated_amount
    db.flush()

    previous = request.status
    if decision is ApprovalDecision.REJECTED:
        request.status = RequestStatus.REJECTED
    else:
        pending = db.scalars(
            select(func.count())
            .select_from(Approval)
            .where(
                Approval.organization_id == request.organization_id,
                Approval.policy_evaluation_id == approval.policy_evaluation_id,
                Approval.decision != ApprovalDecision.APPROVED,
            )
        ).one()
        if pending == 0:
            request.status = RequestStatus.APPROVED
            request.approved_amount = request.estimated_amount
    _audit(
        db,
        request,
        user,
        "REVIEW_DECIDED",
        {
            "approval_id": str(approval.id),
            "required_role": approval.required_role,
            "decision": decision.value,
            "from_status": previous.value,
            "to_status": request.status.value,
        },
    )
    db.commit()
    db.refresh(request)
    return request


MAX_REVIEWER_QUESTION_CHARS = 500


def request_more_details(
    db: Session, user: User, approval_id: uuid.UUID, question: str
) -> ProcurementRequest:
    """A reviewer sends the request back to the requester with one question (D-068).

    The same checks as a decision run first. The question opens the next clarification round
    (the limit of 2 rounds counts system and reviewer questions together), the request goes
    to NEEDS_CLARIFICATION and leaves the queue. The requester's answer runs the whole
    pipeline again, so a new decision and new review items follow; this item stays PENDING
    but is no longer the current review, exactly like any re-evaluated request.
    """
    question = question.strip()
    checked = _check_reviewer_action(db, user, approval_id, "MORE_DETAILS_REQUESTED")
    request = checked.request
    if reviewer_questions_used(rounds_of(db, request)) >= MAX_REVIEWER_QUESTIONS:
        raise Conflict(
            f"Reviewers already asked {MAX_REVIEWER_QUESTIONS} questions on this request. "
            "Approve or reject it."
        )
    request.clarification_round += 1
    db.add(
        Clarification(
            organization_id=request.organization_id,
            request_id=request.id,
            round_number=request.clarification_round,
            # A person's question, shown to the requester as plain text. Never policy.
            questions=[
                {"field": REVIEWER_QUESTION_FIELD, "question": question, "asked_by": user.full_name}
            ],
        )
    )
    previous = request.status
    request.status = RequestStatus.NEEDS_CLARIFICATION
    _audit(
        db,
        request,
        user,
        "MORE_DETAILS_REQUESTED",
        {
            "approval_id": str(checked.approval.id),
            "round": request.clarification_round,
            "question_chars": len(question),
            "from_status": previous.value,
            "to_status": request.status.value,
        },
    )
    db.commit()
    db.refresh(request)
    return request


def _audit(
    db: Session, request: ProcurementRequest, user: User, action: str, details: dict[str, object]
) -> None:
    db.add(
        AuditEvent(
            organization_id=request.organization_id,
            actor_type=ActorType.USER,
            actor_user_id=user.id,
            action=action,
            entity_type="procurement_request",
            entity_id=request.id,
            details=details,
        )
    )
