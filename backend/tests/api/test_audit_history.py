"""Reading the audit trail (D-069): a request's history and the company audit log."""
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import AuditEvent, Organization, User
from app.models.enums import ActorType
from tests.api.conftest import ScriptedAI
from tests.api.test_reviews import (
    FINANCE,
    MANAGER,
    MANAGER_LEVEL,
    PROCUREMENT,
    SENIOR,
    as_,
    decide,
    item_for,
    submit,
)
from tests.api.test_reviews import employee  # noqa: F401 - pytest fixture
from tests.db.db_factories import make_org, make_user

pytestmark = pytest.mark.integration


def history(client: TestClient, request_id: str, who: str | None = None):  # type: ignore[no-untyped-def]
    return client.get(f"/api/v1/requests/{request_id}/history", headers=as_(who))


def company_log(client: TestClient, who: str | None, query: str = ""):  # type: ignore[no-untyped-def]
    return client.get(f"/api/v1/audit{query}", headers=as_(who))


# --- one request's history ----------------------------------------------------------------------


def test_requester_sees_what_happened_in_plain_words(
    client: TestClient, ai: ScriptedAI, employee: User
) -> None:
    request_id = submit(client, ai, MANAGER_LEVEL)["id"]
    approval_id = item_for(client, MANAGER, request_id)["approval_id"]
    assert decide(client, MANAGER, approval_id, "APPROVED").status_code == 200

    response = history(client, request_id)
    assert response.status_code == 200
    items = response.json()["items"]
    assert [i["action"] for i in items] == [
        "REQUEST_RECEIVED",
        "EXTRACTION_COMPLETED",
        "POLICY_EVALUATED",
        "REVIEW_DECIDED",
    ]
    assert [i["summary"] for i in items] == [
        "Request submitted.",
        "The system read the request.",
        "Company rules were checked.",
        "A reviewer approved it.",
    ]
    assert [i["actor"] for i in items] == ["Demo Employee", "System", "System", "Demo Manager"]
    assert items[2]["status_after"] == "AWAITING_APPROVAL" and items[3]["status_after"] == "APPROVED"
    assert all(i["details"] is None for i in items)  # no rule IDs or roles for requesters
    assert "POL-" not in response.text
    assert all(i["at"].endswith("Z") for i in items)


def test_reviewer_sees_the_recorded_details(
    client: TestClient, ai: ScriptedAI, employee: User
) -> None:
    request_id = submit(client, ai, MANAGER_LEVEL)["id"]
    items = history(client, request_id, MANAGER).json()["items"]
    evaluated = next(i for i in items if i["action"] == "POLICY_EVALUATED")
    assert evaluated["details"]["rules"] == ["POL-002"]
    assert evaluated["details"]["outcome"] == "HUMAN_REVIEW"


def test_events_about_other_peoples_attempts_are_for_reviewers_only(
    client: TestClient, ai: ScriptedAI, employee: User, session: Session
) -> None:
    request_id = submit(client, ai, MANAGER_LEVEL)["id"]
    manager = session.query(User).filter_by(email=MANAGER).one()
    session.add(
        AuditEvent(
            organization_id=employee.organization_id,
            actor_type=ActorType.USER,
            actor_user_id=manager.id,
            action="REVIEW_DECISION_REFUSED",
            entity_type="procurement_request",
            entity_id=uuid.UUID(request_id),
            details={"rules": ["POL-009"]},
        )
    )
    session.flush()
    assert "REVIEW_DECISION_REFUSED" not in history(client, request_id).text
    assert "REVIEW_DECISION_REFUSED" in history(client, request_id, MANAGER).text


def test_colleagues_and_other_companies_cannot_read_a_history(
    client: TestClient, ai: ScriptedAI, employee: User, session: Session
) -> None:
    request_id = submit(client, ai, MANAGER_LEVEL)["id"]
    colleague = make_user(session, session.get_one(Organization, employee.organization_id))
    assert history(client, request_id, colleague.email).status_code == 404
    outsider = make_user(session, make_org(session), role="SENIOR_MANAGER")
    assert history(client, request_id, outsider.email).status_code == 404
    assert history(client, str(uuid.uuid4())).status_code == 404
    client.cookies.clear()
    assert history(client, request_id).status_code == 401


# --- the company audit log ----------------------------------------------------------------------


def test_only_auditors_see_the_company_log(
    client: TestClient, ai: ScriptedAI, employee: User
) -> None:
    submit(client, ai, MANAGER_LEVEL)
    for who in (PROCUREMENT, SENIOR):
        response = company_log(client, who)
        assert response.status_code == 200, who
        assert response.json()["total"] >= 3
    for who in (None, MANAGER, FINANCE):
        response = company_log(client, who)
        assert response.status_code == 403, who
    assert client.get("/api/v1/me", headers=as_(SENIOR)).json()["can_audit"] is True
    assert client.get("/api/v1/me").json()["can_audit"] is False


def test_the_log_is_newest_first_paged_filtered_and_own_company_only(
    client: TestClient, ai: ScriptedAI, employee: User, session: Session
) -> None:
    submit(client, ai, MANAGER_LEVEL)
    other = make_org(session)
    session.add(
        AuditEvent(
            organization_id=other.id,
            actor_type=ActorType.SYSTEM,
            action="REQUEST_RECEIVED",
            entity_type="procurement_request",
            entity_id=uuid.uuid4(),
            details={},
        )
    )
    session.flush()

    body = company_log(client, PROCUREMENT).json()
    ids = [i["id"] for i in body["items"]]
    assert ids == sorted(ids, reverse=True)
    assert body["items"][0]["action"] == "POLICY_EVALUATED"
    assert body["items"][0]["details"]["rules"] == ["POL-002"]

    page = company_log(client, PROCUREMENT, "?limit=1&offset=1").json()
    assert page["total"] == body["total"] and [i["id"] for i in page["items"]] == ids[1:2]

    only = company_log(client, PROCUREMENT, "?action=REQUEST_RECEIVED").json()
    assert only["total"] == 1  # the other company's event is not counted
    assert {i["action"] for i in only["items"]} == {"REQUEST_RECEIVED"}

    assert company_log(client, PROCUREMENT, "?action=x;drop").status_code == 422
    assert company_log(client, PROCUREMENT, "?limit=1000").status_code == 422


def test_without_company_settings_there_are_no_auditors(
    client: TestClient, session: Session, act_as  # type: ignore[no-untyped-def]
) -> None:
    officer = make_user(session, make_org(session), role="PROCUREMENT_OFFICER")
    act_as(officer)
    assert client.get("/api/v1/audit").status_code == 403
