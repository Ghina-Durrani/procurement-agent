"""The requester withdraws their own request (D-066)."""
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AuditEvent, User
from app.models.enums import RequestStatus
from app.services.extraction import scripted_reply
from tests.api.conftest import ScriptedAI
from tests.api.test_reviews import (
    MANAGER,
    MANAGER_LEVEL,
    as_,
    chairs,
    decide,
    detail,
    item_for,
    queue,
    submit,
)
from tests.db.db_factories import make_request

pytestmark = pytest.mark.integration

from tests.api.test_reviews import employee  # noqa: E402,F401 - pytest fixture


def withdraw(client: TestClient, request_id: str, who: str | None = None):  # type: ignore[no-untyped-def]
    return client.post(f"/api/v1/requests/{request_id}/withdraw", headers=as_(who))


def test_withdraw_while_waiting_for_review_removes_it_from_the_queue(
    client: TestClient, ai: ScriptedAI, session: Session, employee: User  # noqa: F811
) -> None:
    body = submit(client, ai, MANAGER_LEVEL)
    assert body["can_withdraw"] is True
    approval_id = item_for(client, MANAGER, body["id"])["approval_id"]

    response = withdraw(client, body["id"])
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "WITHDRAWN"
    assert response.json()["can_withdraw"] is False
    assert queue(client, MANAGER) == []
    assert decide(client, MANAGER, approval_id, "APPROVED").status_code == 409

    event = session.scalars(
        select(AuditEvent).where(
            AuditEvent.entity_id == uuid.UUID(body["id"]),
            AuditEvent.action == "REQUEST_WITHDRAWN",
        )
    ).one()
    assert event.actor_user_id == employee.id
    assert event.details == {"from_status": "AWAITING_APPROVAL", "to_status": "WITHDRAWN"}


def test_approved_request_can_be_withdrawn_until_a_purchase_order_exists(
    client: TestClient, ai: ScriptedAI, employee: User  # noqa: F811
) -> None:
    body = submit_cleared(client, ai)
    assert body["status"] == "APPROVED" and body["can_withdraw"] is True
    assert withdraw(client, body["id"]).json()["status"] == "WITHDRAWN"


def submit_cleared(client: TestClient, ai: ScriptedAI) -> dict:  # type: ignore[type-arg]
    text, reply = chairs("30000", "Rs 30,000")
    ai.script(reply)
    return client.post("/api/v1/requests", json={"message": text}).json()


def test_waiting_for_clarification_can_be_withdrawn_and_no_answer_is_taken(
    client: TestClient, ai: ScriptedAI, employee: User  # noqa: F811
) -> None:
    ai.script(
        scripted_reply(
            {"item_description": "office chairs", "quantity": 8},
            {"item_description": "office chairs", "quantity": "8 office chairs"},
        )
    )
    body = client.post("/api/v1/requests", json={"message": "Need 8 office chairs."}).json()
    assert body["status"] == "NEEDS_CLARIFICATION"
    assert withdraw(client, body["id"]).status_code == 200
    response = client.post(
        f"/api/v1/requests/{body['id']}/clarifications", json={"answer": "Rs 30,000"}
    )
    assert response.status_code == 409


@pytest.mark.parametrize(
    "status", [RequestStatus.BLOCKED, RequestStatus.REJECTED, RequestStatus.WITHDRAWN, RequestStatus.ORDERED]
)
def test_closed_or_later_requests_cannot_be_withdrawn(
    client: TestClient, session: Session, employee: User, status: RequestStatus  # noqa: F811
) -> None:
    from app.models import Organization

    org = session.get(Organization, employee.organization_id)
    assert org is not None
    request = make_request(session, org, employee, status=status)
    response = withdraw(client, str(request.id))
    assert response.status_code == 409
    assert detail(client, str(request.id))["can_withdraw"] is False


def test_only_the_requester_can_withdraw(
    client: TestClient, ai: ScriptedAI, employee: User  # noqa: F811
) -> None:
    body = submit(client, ai, MANAGER_LEVEL)
    # The manager reviewing it is not the requester: same answer as an unknown id.
    response = withdraw(client, body["id"], MANAGER)
    assert response.status_code == 404
    assert withdraw(client, str(uuid.uuid4())).json() == response.json()
    assert detail(client, body["id"])["status"] == "AWAITING_APPROVAL"
