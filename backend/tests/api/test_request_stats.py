"""Dashboard counts: the user's own requests by status, nobody else's."""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import Organization, ProcurementRequest, User
from app.models.enums import RequestStatus
from tests.db.db_factories import make_org, make_user

pytestmark = pytest.mark.integration

URL = "/api/v1/requests/stats"


def add(session: Session, user: User, status: RequestStatus) -> None:
    session.add(
        ProcurementRequest(
            organization_id=user.organization_id,
            requester_id=user.id,
            raw_message="Need 1 desk",
            status=status,
        )
    )
    session.flush()


def test_counts_only_the_users_own_requests(
    client: TestClient, session: Session, act_as  # type: ignore[no-untyped-def]
) -> None:
    user = make_user(session, make_org(session))
    colleague = make_user(session, session.get_one(Organization, user.organization_id))
    stranger = make_user(session, make_org(session))
    for status in (RequestStatus.APPROVED, RequestStatus.APPROVED, RequestStatus.BLOCKED):
        add(session, user, status)
    add(session, colleague, RequestStatus.APPROVED)
    add(session, stranger, RequestStatus.REJECTED)

    act_as(user)
    body = client.get(URL).json()
    assert body == {"by_status": {"APPROVED": 2, "BLOCKED": 1}, "total": 3}


def test_no_requests_means_zero(client: TestClient, session: Session, act_as) -> None:  # type: ignore[no-untyped-def]
    act_as(make_user(session, make_org(session)))
    assert client.get(URL).json() == {"by_status": {}, "total": 0}


def test_signed_out_is_refused(client: TestClient) -> None:
    assert client.get(URL).status_code == 401
