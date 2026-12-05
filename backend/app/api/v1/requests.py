"""Thin router for procurement requests: parse, call the service, return the schema."""
import uuid
from typing import Annotated

from fastapi import APIRouter, Query, status

from app.api.deps import CurrentUser, DbSession, IntakeAI
from app.models import ProcurementRequest, User
from app.models.enums import ApprovalDecision
from app.schemas.requests import (
    ApprovalRead,
    ClarificationAnswer,
    RequestCreate,
    RequestDetail,
    RequestList,
    RequestStats,
    RequestSummary,
)
from app.services.intake.clarification import answer_clarification, rounds_of
from app.core.errors import NotFound
from app.services.audit.history import may_see_request
from app.services.intake.visibility import is_reviewer
from app.services.intake.withdraw import withdraw_request
from app.services.review.service import UNDER_REVIEW, approvals_of
from app.services.intake.service import (
    count_own_requests_by_status,
    get_company_request,
    latest_evaluations,
    latest_extraction,
    list_own_requests,
    submit_request,
)

router = APIRouter(prefix="/requests", tags=["requests"])


def _detail(db: DbSession, user: CurrentUser, request: ProcurementRequest) -> RequestDetail:
    evaluation = latest_evaluations(db, user, [request.id]).get(request.id)
    requester = db.get(User, request.requester_id)
    return RequestDetail.from_records(
        request,
        latest_extraction(db, request),
        evaluation,
        rounds_of(db, request),
        [
            ApprovalRead.from_row(a, d)
            for a, d in approvals_of(db, request)
            # A pending item counts only while the request is under review and the item
            # belongs to its current decision; otherwise nobody is acting on it (D-068).
            if a.decision is not ApprovalDecision.PENDING
            or (
                request.status in UNDER_REVIEW
                and evaluation is not None
                and a.policy_evaluation_id == evaluation.id
            )
        ],
        # Decided on the server from the user's role (D-067); the client cannot ask for more.
        full_details=is_reviewer(db, user),
        viewer_is_requester=request.requester_id == user.id,
        requester_name=requester.full_name if requester is not None else None,
    )


@router.post("", status_code=status.HTTP_201_CREATED, response_model=RequestDetail)
def create_request(
    body: RequestCreate, db: DbSession, user: CurrentUser, ai: IntakeAI
) -> RequestDetail:
    return _detail(db, user, submit_request(db, user, body.message, ai))


@router.get("", response_model=RequestList)
def list_requests(
    db: DbSession,
    user: CurrentUser,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> RequestList:
    items, total = list_own_requests(db, user, limit, offset)
    evaluations = latest_evaluations(db, user, [item.id for item in items])
    return RequestList(
        items=[RequestSummary.from_rows(item, evaluations.get(item.id)) for item in items],
        total=total,
    )


@router.get("/stats", response_model=RequestStats)
def request_stats(db: DbSession, user: CurrentUser) -> RequestStats:
    """The user's own requests counted by status, for the dashboard."""
    counts = count_own_requests_by_status(db, user)
    return RequestStats(by_status=counts, total=sum(counts.values()))  # type: ignore[arg-type]


@router.get("/{request_id}", response_model=RequestDetail)
def read_request(request_id: uuid.UUID, db: DbSession, user: CurrentUser) -> RequestDetail:
    """The requester, an auditor, or a reviewer involved with this request (least privilege)."""
    request = get_company_request(db, user, request_id)
    if not may_see_request(db, user, request):
        raise NotFound("Request not found.")  # 404, not 403: do not reveal that it exists
    return _detail(db, user, request)


@router.post("/{request_id}/clarifications", response_model=RequestDetail)
def answer_request_clarification(
    request_id: uuid.UUID,
    body: ClarificationAnswer,
    db: DbSession,
    user: CurrentUser,
    ai: IntakeAI,
) -> RequestDetail:
    """The requester answers the open questions; the request is processed again (D-064)."""
    return _detail(db, user, answer_clarification(db, user, request_id, body.answer, ai))


@router.post("/{request_id}/withdraw", response_model=RequestDetail)
def withdraw_own_request(request_id: uuid.UUID, db: DbSession, user: CurrentUser) -> RequestDetail:
    """The requester withdraws their own request while no purchase order exists (D-066)."""
    return _detail(db, user, withdraw_request(db, user, request_id))
