"""R3-13: a reviewer of the same company may read a request in full, read-only.

Same rule as the request history (D-069). Answering and withdrawing stay with the requester.
"""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import Organization, User
from tests.api.auth_helpers import session_cookie_for
from tests.api.conftest import ScriptedAI
from tests.api.test_reviews import MANAGER, MANAGER_LEVEL, as_, submit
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
