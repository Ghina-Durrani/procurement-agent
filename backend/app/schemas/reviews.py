"""API shapes for the review queue (D-065). All request text is data, shown as plain text."""
import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_serializer, model_validator

from app.models.enums import Priority, RequestStatus
from app.schemas.requests import ClarificationRead, RuleRead, _utc
from app.services.review.service import MAX_REVIEWER_QUESTION_CHARS, QueueItem, approve_refusal

MAX_COMMENT_CHARS = 1000


class ReviewDecisionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["APPROVED", "REJECTED"]
    comment: str | None = Field(default=None, description="Required when rejecting.")

    @model_validator(mode="after")
    def _check(self) -> "ReviewDecisionIn":
        comment = (self.comment or "").strip()
        if len(self.comment or "") > MAX_COMMENT_CHARS:
            raise ValueError(f"The comment is too long (maximum {MAX_COMMENT_CHARS} characters).")
        if self.decision == "REJECTED" and not comment:
            raise ValueError("Write why the request is rejected.")
        self.comment = comment or None
        return self


class MoreDetailsIn(BaseModel):
    """A reviewer's question to the requester (D-068). Plain text, shown as text."""

    model_config = ConfigDict(extra="forbid")

    question: str

    @model_validator(mode="after")
    def _check(self) -> "MoreDetailsIn":
        if not self.question.strip():
            raise ValueError("Write what you need to know.")
        if len(self.question) > MAX_REVIEWER_QUESTION_CHARS:
            raise ValueError(
                f"The question is too long (maximum {MAX_REVIEWER_QUESTION_CHARS} characters)."
            )
        return self


class ReviewItem(BaseModel):
    approval_id: uuid.UUID
    required_role: str
    request_id: uuid.UUID
    status: RequestStatus
    message: str
    submitted_at: datetime
    requester_name: str
    item_description: str | None
    quantity: int | None
    estimated_total: str | None  # decimal string (Handbook §3)
    currency: str | None
    supplier_name: str | None
    triggered_rules: list[RuleRead]
    # When it is needed and how urgent, so the reviewer can weigh it (manual test R3-5).
    proposed_priority: Priority | None
    needed_by_date: date | None
    # UX hints only; the server checks everything again when a decision is sent.
    approve_blocked_reason: str | None
    reviewer_questions_left: int
    # The requester is answering a reviewer's question: shown, but not decidable yet (R3-12).
    waiting_for_requester: bool
    # Every follow-up question (system and reviewers) with the requester's answers, oldest
    # first. Plain text written by people: shown as text, never as HTML.
    clarifications: list[ClarificationRead]

    @field_serializer("submitted_at")
    def _submitted_at(self, value: datetime) -> str:
        return _utc(value)

    @classmethod
    def from_item(cls, item: QueueItem) -> "ReviewItem":
        request = item.request
        return cls(
            approval_id=item.approval.id,
            required_role=item.approval.required_role,
            request_id=request.id,
            status=request.status,
            message=request.raw_message,
            submitted_at=request.submitted_at,
            requester_name=item.requester.full_name,
            item_description=request.item_description,
            quantity=request.quantity,
            estimated_total=str(request.estimated_amount) if request.estimated_amount is not None else None,
            currency=request.currency,
            supplier_name=request.supplier_name,
            triggered_rules=[RuleRead.model_validate(rule) for rule in item.evaluation.triggered_rules],
            proposed_priority=request.proposed_priority,
            needed_by_date=request.needed_by_date,
            approve_blocked_reason=approve_refusal(request, item.evaluation),
            reviewer_questions_left=item.reviewer_questions_left,
            waiting_for_requester=item.waiting_for_requester,
            clarifications=[ClarificationRead.from_row(row) for row in item.rounds],
        )


class ReviewQueue(BaseModel):
    items: list[ReviewItem]
