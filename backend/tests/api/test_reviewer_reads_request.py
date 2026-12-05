"""Who may read a request (R3-13, least privilege from 2026-12-06), always read-only.

The requester; an auditor; a reviewer whose role can decide one of its items (the ladder
counts); a reviewer who acted on it. Not every reviewer. The history follows the same rule.
"""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import Organization, User
from tests.api.auth_helpers import session_cookie_for
from tests.api.conftest import ScriptedAI
from tests.api.test_reviews import FINANCE, MANAGER, MANAGER_LEVEL, PROCUREMENT, SENIOR, as_, submit
from tests.api.test_reviews import employee  # noqa: F401 - pytest fixture
from tests.db.db_factories import make_org, make_user

pytestmark = pytest.mark.integration

URL = "/api/v1/requests"


def test_a_reviewer_reads_a_colleagues_request_in_full(
    client: TestClient, ai: ScriptedAI, employee: User  # noqa: F811
) -> None:
    request_id = submit(client, ai, MANAGER_LEVEL)["id"]
    response = client.get(f"{URL}/{request_id}", headers=as_(MANAGER))
    assert response.status_code == 200
    body = response.json()
    assert body["full_details"] is True and body["decision"] is not None
    assert body["viewer_is_requester"] is False
    assert body["can_withdraw"] is False  # only the requester may withdraw
    assert body["requester_name"] == employee.full_name
    assert any(field["value"] for field in body["fields"])  # every field the system read

    # Read-only: the reviewer can neither withdraw nor answer for the requester.
    assert client.post(f"{URL}/{request_id}/withdraw", headers=as_(MANAGER)).status_code == 404
    answer = client.post(f"{URL}/{request_id}/clarifications", json={"answer": "x"}, headers=as_(MANAGER))
    assert answer.status_code == 404


def test_the_requester_still_reads_their_own(
    client: TestClient, ai: ScriptedAI, employee: User  # noqa: F811
) -> None:
    request_id = submit(client, ai, MANAGER_LEVEL)["id"]
    body = client.get(f"{URL}/{request_id}").json()
    assert body["viewer_is_requester"] is True
    assert body["can_withdraw"] is True


def test_a_colleague_who_reviews_nothing_gets_404(
    client: TestClient, ai: ScriptedAI, employee: User, session: Session  # noqa: F811
) -> None:
    request_id = submit(client, ai, MANAGER_LEVEL)["id"]
    colleague = make_user(session, session.get_one(Organization, employee.organization_id))
    response = client.get(f"{URL}/{request_id}", headers=_cookie(session, colleague))
    assert response.status_code == 404


def test_a_reviewer_of_another_company_gets_404(
    client: TestClient, ai: ScriptedAI, employee: User, session: Session  # noqa: F811
) -> None:
    request_id = submit(client, ai, MANAGER_LEVEL)["id"]
    outsider = make_user(session, make_org(session), role="MANAGER")
    response = client.get(f"{URL}/{request_id}", headers=_cookie(session, outsider))
    assert response.status_code == 404


def _cookie(session: Session, user: User) -> dict[str, str]:
    name, token = session_cookie_for(session, user)
    return {"Cookie": f"{name}={token}"}


def test_a_reviewer_not_involved_gets_404_for_the_request_and_its_history(
    client: TestClient, ai: ScriptedAI, employee: User  # noqa: F811
) -> None:
    # Manual test round 5: the finance approver could open a manager's item about chairs.
    request_id = submit(client, ai, MANAGER_LEVEL)["id"]
    assert client.get(f"{URL}/{request_id}", headers=as_(FINANCE)).status_code == 404
    assert client.get(f"{URL}/{request_id}/history", headers=as_(FINANCE)).status_code == 404


def test_the_ladder_and_auditors_may_read_it(
    client: TestClient, ai: ScriptedAI, employee: User  # noqa: F811
) -> None:
    request_id = submit(client, ai, MANAGER_LEVEL)["id"]
    for who in (SENIOR, PROCUREMENT):  # a higher role, and an auditor
        assert client.get(f"{URL}/{request_id}", headers=as_(who)).status_code == 200, who
        assert client.get(f"{URL}/{request_id}/history", headers=as_(who)).status_code == 200, who
