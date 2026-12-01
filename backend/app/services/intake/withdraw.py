"""The requester withdraws their own request (D-066).

The request is not deleted or edited (D-041): only its status becomes WITHDRAWN, and an audit
event records who did it and from which status. Pending reviews and clarification questions
stop counting because every later step checks the status first. A withdrawn request is also
left out of the split-purchase sum (POL-004 ignores WITHDRAWN).
"""
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import Conflict, NotFound
from app.models import AuditEvent, ProcurementRequest, User
from app.models.enums import ActorType, RequestStatus

# Until a purchase order exists the requester may still change their mind. Decided or
# closed requests (BLOCKED, REJECTED, WITHDRAWN) and later stages (QUOTING, ORDERED) may not.
WITHDRAWABLE = frozenset(
    {
        RequestStatus.RECEIVED,
        RequestStatus.NEEDS_CLARIFICATION,
        RequestStatus.NEEDS_VERIFICATION,
        RequestStatus.AWAITING_APPROVAL,
        RequestStatus.APPROVED,
    }
)


def withdraw_request(db: Session, user: User, request_id: uuid.UUID) -> ProcurementRequest:
    request = db.scalars(
        select(ProcurementRequest)
        .where(
            ProcurementRequest.id == request_id,
            ProcurementRequest.organization_id == user.organization_id,
            ProcurementRequest.requester_id == user.id,
        )
        .with_for_update()  # a reviewer deciding at the same moment waits for this
    ).one_or_none()
    if request is None:
        raise NotFound("Request not found.")
    if request.status not in WITHDRAWABLE:
        raise Conflict("This request can no longer be withdrawn.")
    previous = request.status
    request.status = RequestStatus.WITHDRAWN
    db.add(
        AuditEvent(
            organization_id=request.organization_id,
            actor_type=ActorType.USER,
            actor_user_id=user.id,
            action="REQUEST_WITHDRAWN",
            entity_type="procurement_request",
            entity_id=request.id,
            details={"from_status": previous.value, "to_status": request.status.value},
        )
    )
    db.commit()
    db.refresh(request)
    return request
