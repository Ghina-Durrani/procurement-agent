"""API shapes for procurement requests (the boundary between the frontend and the services).

All text in these responses (the message, extracted values, rule reasons) is data. The
frontend shows it as plain text, never as HTML.
"""
import uuid
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_serializer, field_validator

from app.config import get_settings
from app.models import (
    Approval,
    Clarification,
    Extraction,
    PolicyEvaluation,
    ProcurementRequest,
    User,
)
from app.models.enums import ExtractionStatus, PolicyOutcome, Priority, RequestStatus
from app.services.extraction.schemas import EXTRACTED_FIELDS
from app.services.intake.clarification import (
    MAX_ANSWER_CHARS,
    MAX_REVIEWER_QUESTIONS,
    MAX_ROUNDS,
)
from app.services.intake.visibility import plain_reasons
from app.services.intake.withdraw import WITHDRAWABLE


def _utc(value: datetime) -> str:
    # Handbook §3: ISO-8601 in UTC with "Z", whatever time zone the database session uses.
    return value.astimezone(UTC).isoformat().replace("+00:00", "Z")


class RequestCreate(BaseModel):
    # Unknown fields are refused, so a client cannot send organization_id, status or similar.
    model_config = ConfigDict(extra="forbid")

    message: str = Field(description="The request in the employee's own words. Untrusted text.")

    @field_validator("message")
    @classmethod
    def _check_message(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Write what you need to buy.")
        limit = get_settings().max_message_chars
        if len(value) > limit:
            raise ValueError(f"The message is too long (maximum {limit} characters).")
        return value  # kept exactly as written; the original is never edited (D-041)


class ClarificationAnswer(BaseModel):
    model_config = ConfigDict(extra="forbid")

    answer: str = Field(description="The requester's answer to the open questions. Untrusted text.")

    @field_validator("answer")
    @classmethod
    def _check_answer(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Write your answer.")
        if len(value) > MAX_ANSWER_CHARS:
            raise ValueError(f"The answer is too long (maximum {MAX_ANSWER_CHARS} characters).")
        return value  # kept exactly as written


class QuestionRead(BaseModel):
    field: str
    # Fixed system text, or a reviewer's own question (D-068); never written by the AI.
    question: str
    asked_by: str | None = None  # the reviewer's name; None for the system's questions


class ClarificationRead(BaseModel):
    round_number: int
    questions: list[QuestionRead]
    answer: str | None
    asked_at: datetime
    answered_at: datetime | None

    @field_serializer("asked_at")
    def _asked_at(self, value: datetime) -> str:
        return _utc(value)

    @field_serializer("answered_at")
    def _answered_at(self, value: datetime | None) -> str | None:
        return _utc(value) if value is not None else None

    @classmethod
    def from_row(cls, row: Clarification) -> "ClarificationRead":
        return cls(
            round_number=row.round_number,
            questions=[QuestionRead.model_validate(q) for q in row.questions],
            answer=row.answer_text,
            asked_at=row.asked_at,
            answered_at=row.answered_at,
        )


class ApprovalRead(BaseModel):
    """One review of a request, as the requester sees it."""

    required_role: str
    decision: Literal["PENDING", "APPROVED", "REJECTED"]
    decided_by: str | None
    decided_at: datetime | None
    comment: str | None

    @field_serializer("decided_at")
    def _decided_at(self, value: datetime | None) -> str | None:
        return _utc(value) if value is not None else None

    @classmethod
    def from_row(cls, approval: Approval, decider: User | None) -> "ApprovalRead":
        return cls(
            required_role=approval.required_role,
            decision=approval.decision.value,
            decided_by=decider.full_name if decider is not None else None,
            decided_at=approval.decided_at,
            comment=approval.comment,
        )


class RuleRead(BaseModel):
    rule_id: str
    outcome: PolicyOutcome
    reason: str
    required_approver_role: str | None = None


class DecisionRead(BaseModel):
    """The latest policy engine result. Produced by code, never by the AI."""

    outcome: PolicyOutcome
    triggered_rules: list[RuleRead]
    required_approver_roles: list[str]
    policy_version: str | None
    evaluated_at: datetime

    @field_serializer("evaluated_at")
    def _evaluated_at(self, value: datetime) -> str:
        return _utc(value)

    @classmethod
    def from_row(cls, row: PolicyEvaluation) -> "DecisionRead":
        return cls(
            outcome=row.outcome,
            triggered_rules=[RuleRead.model_validate(rule) for rule in row.triggered_rules],
            required_approver_roles=list(row.required_approver_roles),
            policy_version=row.policy_version,
            evaluated_at=row.created_at,
        )


class FieldRead(BaseModel):
    """One field as the AI read it and the evidence check kept it."""

    name: str
    status: str  # PRESENT, MISSING, AMBIGUOUS or CONFLICTING
    value: str | None


class AmountCheckRead(BaseModel):
    """The amount the rules used when it is higher than the stated total (D-071, D-072).

    Code worked it out as quantity × unit price, both backed by the request's own words.
    The stated total stays in `fields` exactly as written.
    """

    amount: str
    quantity: int
    unit_price: str
    currency: str | None = None


class RequestSummary(BaseModel):
    id: uuid.UUID
    status: RequestStatus
    message: str
    submitted_at: datetime
    outcome: PolicyOutcome | None = None
    proposed_priority: Priority | None = None

    @field_serializer("submitted_at")
    def _submitted_at(self, value: datetime) -> str:
        return _utc(value)

    @classmethod
    def from_rows(
        cls, request: ProcurementRequest, evaluation: PolicyEvaluation | None
    ) -> "RequestSummary":
        return cls(
            id=request.id,
            status=request.status,
            message=request.raw_message,
            submitted_at=request.submitted_at,
            outcome=evaluation.outcome if evaluation is not None else None,
            proposed_priority=request.proposed_priority,
        )


class RequestDetail(RequestSummary):
    extraction_status: ExtractionStatus | None = None
    missing_fields: list[str] = []
    fields: list[FieldRead] = []
    # Set only when the rules used a higher calculated amount than the stated total.
    amount_for_approval: AmountCheckRead | None = None
    # D-067: True only for reviewers. Requesters get `reasons` in plain words, and `decision`
    # and `read_by` are left out of their answer entirely (not just hidden in the browser).
    full_details: bool = False
    reasons: list[str] = []
    # Which AI read the request, so a fake development answer is never taken for a real one.
    read_by: str | None = None
    # Rule IDs, exact reasons (limits, totals) and approver roles: reviewers only.
    decision: DecisionRead | None = None
    # Every clarification round, oldest first; the last one is open while status is
    # NEEDS_CLARIFICATION and its answer is null.
    clarifications: list[ClarificationRead] = []
    max_clarification_rounds: int = MAX_ROUNDS  # the system's own rounds only (D-068 (2))
    max_reviewer_questions: int = MAX_REVIEWER_QUESTIONS
    # The deadline read from the request as a date ("by Friday" -> that Friday), R3-5.
    needed_by_date: date | None = None
    # Human reviews of this request (D-065), oldest first.
    approvals: list[ApprovalRead] = []
    # UX hint for the Withdraw button; the server checks again (D-066).
    can_withdraw: bool = False
    # True when the reader wrote the request; a reviewer reading it can neither answer nor
    # withdraw (UX hints; the answer and withdraw endpoints check the requester again).
    viewer_is_requester: bool = True
    requester_name: str | None = None

    @classmethod
    def from_records(
        cls,
        request: ProcurementRequest,
        extraction: Extraction | None,
        evaluation: PolicyEvaluation | None,
        clarifications: list[Clarification] | None = None,
        approvals: list[ApprovalRead] | None = None,
        *,
        full_details: bool = False,
        viewer_is_requester: bool = True,
        requester_name: str | None = None,
    ) -> "RequestDetail":
        summary = RequestSummary.from_rows(request, evaluation)
        return cls(
            **summary.model_dump(),
            extraction_status=request.extraction_status,
            missing_fields=list(request.missing_fields or []),
            needed_by_date=request.needed_by_date,
            fields=_fields(extraction),
            amount_for_approval=_amount_for_approval(extraction),
            full_details=full_details,
            reasons=(
                plain_reasons(evaluation.triggered_rules, request.status)
                if evaluation is not None
                else []
            ),
            read_by=extraction.model_name if full_details and extraction is not None else None,
            decision=DecisionRead.from_row(evaluation) if full_details and evaluation is not None else None,
            clarifications=[ClarificationRead.from_row(row) for row in clarifications or []],
            approvals=approvals or [],
            can_withdraw=viewer_is_requester and request.status in WITHDRAWABLE,
            viewer_is_requester=viewer_is_requester,
            requester_name=requester_name,
        )


def _fields(extraction: Extraction | None) -> list[FieldRead]:
    if extraction is None:
        return []
    stored: dict[str, Any] = extraction.extracted_data.get("fields", {})
    result = []
    for name in EXTRACTED_FIELDS:
        field = stored.get(name) or {}
        status = str(field.get("status", "MISSING"))
        value = field.get("value")
        # Only a PRESENT value is shown as a value; other statuses carry no trusted value.
        shown = str(value) if status == "PRESENT" and value is not None else None
        result.append(FieldRead(name=name, status=status, value=shown))
    return result


def _amount_for_approval(extraction: Extraction | None) -> AmountCheckRead | None:
    """Quantity × unit price, shown only when the rules used it instead of the stated total."""
    if extraction is None:
        return None
    data: dict[str, Any] = extraction.extracted_data
    fields: dict[str, Any] = data.get("fields", {})
    try:
        calculated = Decimal(str(data["calculated_total"]))
        stated = Decimal(str(fields["estimated_total"]["value"]))
        quantity = int(fields["quantity"]["value"])
    except (KeyError, TypeError, ValueError, ArithmeticError):
        return None
    # Equal only when the total was worked out from a price per item (D-071 (7)).
    if calculated < stated or quantity <= 0:
        return None
    currency = fields.get("currency") or {}
    return AmountCheckRead(
        amount=_plain(calculated),
        quantity=quantity,
        unit_price=_plain(calculated / quantity),
        currency=str(currency["value"]) if currency.get("status") == "PRESENT" and currency.get("value") else None,
    )


def _plain(value: Decimal) -> str:
    # "51000", "3333.33": no exponent, no trailing zeros, the same style as the field values.
    return format(value.normalize(), "f")


class RequestList(BaseModel):
    items: list[RequestSummary]
    total: int


class RequestStats(BaseModel):
    """Counts of the user's own requests by status; statuses with none are left out."""

    by_status: dict[RequestStatus, int]
    total: int
