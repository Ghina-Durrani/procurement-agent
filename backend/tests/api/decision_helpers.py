"""Read a request's full policy decision in tests, as the reviewers' view of it (D-067).

Requesters no longer receive rule IDs and exact reasons in their API answers, but pipeline
tests still need to check them. These helpers read the same rows the app shows reviewers,
through the same app functions, so the tests check the real saved decision.
"""
import uuid
from typing import Any

from app.models import ProcurementRequest, User
from app.schemas.requests import DecisionRead
from app.services.intake.service import latest_evaluations, latest_extraction
from tests.api.auth_helpers import ACTIVE_DB


def _request(body: dict[str, Any]) -> ProcurementRequest:
    return ACTIVE_DB[0].get_one(ProcurementRequest, uuid.UUID(str(body["id"])))


def decision_of(body: dict[str, Any]) -> dict[str, Any]:
    """The latest INTAKE decision of the request in an API answer, as JSON (reviewers' view)."""
    db = ACTIVE_DB[0]
    request = _request(body)
    requester = db.get_one(User, request.requester_id)
    evaluation = latest_evaluations(db, requester, [request.id])[request.id]
    return DecisionRead.from_row(evaluation).model_dump(mode="json")


def read_by_of(body: dict[str, Any]) -> str | None:
    """Which AI read the request (reviewers' view)."""
    extraction = latest_extraction(ACTIVE_DB[0], _request(body))
    return extraction.model_name if extraction is not None else None
