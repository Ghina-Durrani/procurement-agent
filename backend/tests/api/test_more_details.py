"""A reviewer asks the requester for more details instead of deciding (D-068)."""
import uuid
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AuditEvent, Clarification, ProcurementRequest, User
from app.services.intake.clarification import MAX_REVIEWER_QUESTIONS, REVIEWER_QUESTION_FIELD
from tests.api.conftest import ScriptedAI
from tests.api.test_reviews import (
    MANAGER,
    MANAGER_LEVEL,
    PROCUREMENT,
    SENIOR,
    as_,
    decide,
    detail,
    item_for,
    queue,
    submit,
)
from tests.api.test_reviews import employee  # noqa: F401 - pytest fixture
from tests.db.db_factories import make_org, make_user

pytestmark = pytest.mark.integration

QUESTION = "Which model of chair do you need, and is it for the new meeting room only?"


def ask(client: TestClient, who: str | None, approval_id: str, question: str = QUESTION):  # type: ignore[no-untyped-def]
    return client.post(
        f"/api/v1/reviews/{approval_id}/more-details", json={"question": question}, headers=as_(who)
    )


def test_asking_sends_the_request_back_to_the_requester(
    client: TestClient, ai: ScriptedAI, employee: User, session: Session
) -> None:
    request_id = submit(client, ai, MANAGER_LEVEL)["id"]
    approval_id = item_for(client, MANAGER, request_id)["approval_id"]

    response = ask(client, MANAGER, approval_id)
    assert response.status_code == 200
    # It stays in the manager's queue, waiting for the answer, with the question shown (R3-12).
    [waiting] = response.json()["items"]
    assert waiting["waiting_for_requester"] is True
    assert waiting["clarifications"][-1]["questions"][0]["question"] == QUESTION
    # Deciding still waits for the answer.
    refused = client.post(
        f"/api/v1/reviews/{approval_id}/decision", json={"decision": "APPROVED"}, headers=as_(MANAGER)
    )
    assert refused.status_code == 409

    body = detail(client, request_id)
    assert body["status"] == "NEEDS_CLARIFICATION"
    [round_] = body["clarifications"]
    assert round_["questions"] == [
        {"field": "reviewer_question", "question": QUESTION, "asked_by": "Demo Manager"}
    ]
    assert round_["answer"] is None
    assert body["approvals"] == []  # nobody is reviewing while the requester is asked

    [event] = session.scalars(
        select(AuditEvent).where(
            AuditEvent.entity_id == uuid.UUID(request_id), AuditEvent.action == "MORE_DETAILS_REQUESTED"
        )
    ).all()
    assert event.details["question_chars"] == len(QUESTION)
    assert QUESTION not in str(event.details)  # the text stays in the clarification row


def test_the_answer_runs_the_checks_again_and_opens_a_new_review(
    client: TestClient, ai: ScriptedAI, employee: User
) -> None:
    request_id = submit(client, ai, MANAGER_LEVEL)["id"]
    first = item_for(client, MANAGER, request_id)["approval_id"]
    assert ask(client, MANAGER, first).status_code == 200

    ai.script(MANAGER_LEVEL[1])
    answered = client.post(
        f"/api/v1/requests/{request_id}/clarifications", json={"answer": "Model X200, meeting room only."}
    )
    assert answered.status_code == 200, answered.text
    assert answered.json()["status"] == "AWAITING_APPROVAL"

    second = item_for(client, MANAGER, request_id)["approval_id"]
    assert second != first
    assert [a["decision"] for a in detail(client, request_id)["approvals"]] == ["PENDING"]
    # The old item can no longer be decided; the new one can.
    assert decide(client, MANAGER, first, "APPROVED").status_code == 409
    assert decide(client, MANAGER, second, "APPROVED").status_code == 200
    assert detail(client, request_id)["status"] == "APPROVED"


def test_a_reviewer_can_ask_after_the_system_used_its_rounds(
    client: TestClient, ai: ScriptedAI, employee: User, session: Session
) -> None:
    # Manual test R3-6 (2026-12-05): the system's two rounds no longer use up the reviewer's.
    request_id = submit(client, ai, MANAGER_LEVEL)["id"]
    approval_id = item_for(client, MANAGER, request_id)["approval_id"]
    request = session.get_one(ProcurementRequest, uuid.UUID(request_id))
    for number in (1, 2):
        session.add(_round(request, number, "estimated_total"))
    request.clarification_round = 2
    session.flush()
    assert ask(client, MANAGER, approval_id).status_code == 200
    assert detail(client, request_id)["status"] == "NEEDS_CLARIFICATION"


def test_no_more_than_three_reviewer_questions(
    client: TestClient, ai: ScriptedAI, employee: User, session: Session
) -> None:
    request_id = submit(client, ai, MANAGER_LEVEL)["id"]
    item = item_for(client, MANAGER, request_id)
    assert item["reviewer_questions_left"] == MAX_REVIEWER_QUESTIONS
    assert "needed_by_date" in item and "proposed_priority" in item  # R3-5
    request = session.get_one(ProcurementRequest, uuid.UUID(request_id))
    for number in range(1, MAX_REVIEWER_QUESTIONS + 1):
        session.add(_round(request, number, REVIEWER_QUESTION_FIELD))
    request.clarification_round = MAX_REVIEWER_QUESTIONS
    session.flush()
    assert item_for(client, MANAGER, request_id)["reviewer_questions_left"] == 0
    response = ask(client, MANAGER, item["approval_id"])
    assert response.status_code == 409
    assert "3 questions" in response.json()["message"]
    assert detail(client, request_id)["status"] == "AWAITING_APPROVAL"


def _round(request: ProcurementRequest, number: int, field: str) -> Clarification:
    return Clarification(
        organization_id=request.organization_id,
        request_id=request.id,
        round_number=number,
        questions=[{"field": field, "question": "?"}],
        answer_text="answered",
        answered_at=datetime.now(UTC),
    )


@pytest.mark.parametrize(
    "body",
    [{"question": ""}, {"question": "   "}, {"question": "x" * 501}, {"question": "ok?", "decision": "APPROVED"}, {}],
)
def test_the_question_is_checked(
    client: TestClient, ai: ScriptedAI, employee: User, body: dict  # type: ignore[type-arg]
) -> None:
    request_id = submit(client, ai, MANAGER_LEVEL)["id"]
    approval_id = item_for(client, MANAGER, request_id)["approval_id"]
    response = client.post(f"/api/v1/reviews/{approval_id}/more-details", json=body, headers=as_(MANAGER))
    assert response.status_code == 422


def test_the_same_checks_as_a_decision(
    client: TestClient, ai: ScriptedAI, employee: User, session: Session
) -> None:
    request_id = submit(client, ai, MANAGER_LEVEL)["id"]
    approval_id = item_for(client, MANAGER, request_id)["approval_id"]

    assert ask(client, PROCUREMENT, approval_id).status_code == 403  # wrong role
    assert ask(client, None, approval_id).status_code == 403  # the requester is no reviewer
    assert ask(client, MANAGER, str(uuid.uuid4())).status_code == 404
    outsider = make_user(session, make_org(session), role="MANAGER")
    assert ask(client, outsider.email, approval_id).status_code == 404  # another company

    assert ask(client, SENIOR, approval_id).status_code == 200  # the ladder applies too
    assert ask(client, MANAGER, approval_id).status_code == 409  # no longer under review


def test_a_reviewer_cannot_send_back_their_own_request(
    client: TestClient, ai: ScriptedAI, employee: User, session: Session
) -> None:
    request_id = submit(client, ai, MANAGER_LEVEL, who=MANAGER)["id"]
    approval_id = item_for(client, SENIOR, request_id)["approval_id"]
    response = ask(client, MANAGER, approval_id)  # the manager may decide MANAGER items...
    assert response.status_code == 403
    assert response.json()["message"] == "You cannot review your own request."
    refused = session.scalars(
        select(AuditEvent).where(
            AuditEvent.entity_id == uuid.UUID(request_id), AuditEvent.action == "REVIEW_DECISION_REFUSED"
        )
    ).one()
    assert refused.details["action"] == "MORE_DETAILS_REQUESTED"
    assert queue(client, SENIOR) != []  # still waiting for someone else
