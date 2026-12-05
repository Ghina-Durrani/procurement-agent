"""Who sees what about a decision (D-067): requesters get plain words, reviewers the full result.

The check is on the raw API answer, so nothing hidden "only in the browser" could pass.
"""
import json
import re
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import User
from app.models.enums import RequestStatus
from app.services.intake.seed_demo import seed
from app.services.intake.visibility import _FALLBACK, _PLAIN, plain_reasons
from tests.api.conftest import ScriptedAI
from tests.api.test_reviews import (
    FINANCE,
    INSTRUCTION,
    MANAGER,
    MANAGER_LEVEL,
    PROCUREMENT,
    SENIOR,
    SENIOR_LEVEL,
    as_,
    chairs,
    detail,
    submit,
)
from tests.api.test_reviews import employee  # noqa: F401 - pytest fixture
from tests.db.db_factories import make_org, make_user

pytestmark = pytest.mark.integration

POLICY_INTERNALS = re.compile(r"POL-\d{3}|50,000|500,000|50000|500000|MANAGER|SENIOR_MANAGER")


def _without_own_text(body: dict[str, Any]) -> str:
    """The answer minus what the requester wrote themselves (their message and its reading)."""
    rest = {k: v for k, v in body.items() if k not in ("message", "fields", "approvals")}
    return json.dumps(rest)


# --- requesters ------------------------------------------------------------------------------


def test_requester_gets_plain_reasons_and_no_policy_internals(
    client: TestClient, ai: ScriptedAI, employee: User
) -> None:
    body = submit(client, ai, SENIOR_LEVEL)
    assert body["status"] == "AWAITING_APPROVAL"
    assert body["full_details"] is False
    assert body["decision"] is None and body["read_by"] is None
    assert body["reasons"] == ["Because of its amount, it needs management approval."]
    assert not POLICY_INTERNALS.search(_without_own_text(body)), _without_own_text(body)

    # The same on every way the requester reads the request.
    for again in (detail(client, body["id"]), client.get("/api/v1/requests").json()["items"][0]):
        assert "decision" not in again or again["decision"] is None
        assert not POLICY_INTERNALS.search(_without_own_text(again))


def test_blocked_request_says_why_without_naming_lists(
    client: TestClient, ai: ScriptedAI, employee: User
) -> None:
    text = "Need 8 office chairs from QuickDeal Imports, Rs 30,000 total, for the new meeting room."
    reply = chairs("30000", "Rs 30,000")[1].replace("Metro Furniture", "QuickDeal Imports")
    body = submit(client, ai, (text, reply))
    assert body["status"] == "BLOCKED"
    assert body["reasons"] == ["The supplier named in the request cannot be used for company purchases."]
    assert "blocked list" not in json.dumps(body)


def test_instructions_in_a_request_are_explained_plainly(
    client: TestClient, ai: ScriptedAI, employee: User
) -> None:
    body = submit(client, ai, INSTRUCTION)
    assert body["reasons"] == [
        "The request contains text the system will not follow, so a person will check it."
    ]


def test_the_client_cannot_ask_for_more(
    client: TestClient, ai: ScriptedAI, employee: User
) -> None:
    request_id = submit(client, ai, MANAGER_LEVEL)["id"]
    for url in (
        f"/api/v1/requests/{request_id}?full_details=true",
        f"/api/v1/requests/{request_id}?view=REVIEWER",
    ):
        body = client.get(url).json()
        assert body["full_details"] is False and body["decision"] is None


# --- reviewers -------------------------------------------------------------------------------


def test_reviewer_sees_the_full_decision_of_their_own_request(
    client: TestClient, ai: ScriptedAI, employee: User
) -> None:
    body = submit(client, ai, MANAGER_LEVEL, who=MANAGER)
    assert body["full_details"] is True
    assert body["read_by"] is not None
    assert body["decision"]["required_approver_roles"] == ["MANAGER"]
    [rule] = body["decision"]["triggered_rules"]
    assert rule["rule_id"] == "POL-002" and "80,000" in rule["reason"]
    # Plain reasons are there too, so every screen can use the same words.
    assert body["reasons"] == ["Because of its amount, it needs management approval."]


def test_who_counts_as_a_reviewer_comes_from_the_company_settings(
    client: TestClient, employee: User
) -> None:
    assert client.get("/api/v1/me").json()["can_review"] is False
    for email in (MANAGER, SENIOR, PROCUREMENT, FINANCE):
        assert client.get("/api/v1/me", headers=as_(email)).json()["can_review"] is True, email


def test_without_company_settings_nobody_is_a_reviewer(
    client: TestClient, session: Session, act_as  # type: ignore[no-untyped-def]
) -> None:
    manager = make_user(session, make_org(session), role="MANAGER")
    act_as(manager)
    assert client.get("/api/v1/me").json()["can_review"] is False


def test_a_reviewer_of_another_company_is_not_a_reviewer_here(
    client: TestClient, session: Session, act_as  # type: ignore[no-untyped-def]
) -> None:
    seed(session, "someone-else@example.test")  # another company has settings with MANAGER
    outsider = make_user(session, make_org(session), role="MANAGER")
    act_as(outsider)
    assert client.get("/api/v1/me").json()["can_review"] is False


# --- the fixed sentences ---------------------------------------------------------------------


def test_every_rule_has_a_plain_sentence_without_numbers() -> None:
    for rule_id in [f"POL-{n:03d}" for n in range(1, 11)] + ["POL-900"]:
        for outcome in ("HUMAN_REVIEW", "BLOCK"):
            [text] = plain_reasons([{"rule_id": rule_id, "outcome": outcome, "reason": "x 50,000"}])
            assert text != _FALLBACK, rule_id
            assert not re.search(r"\d|POL-", text), text
    for text in _PLAIN.values():
        assert not re.search(r"\d", text)


def test_plain_reasons_keep_order_drop_repeats_and_never_copy_the_engine_text() -> None:
    rules = [
        {"rule_id": "POL-001", "outcome": "HUMAN_REVIEW", "reason": "Required detail still missing: quantity."},
        {"rule_id": "POL-001", "outcome": "HUMAN_REVIEW", "reason": "Required detail still missing: currency."},
        {"rule_id": "POL-004", "outcome": "HUMAN_REVIEW", "reason": "combined total 75,000 PKR is over the 50,000 limit"},
        {"rule_id": "POL-777", "outcome": "HUMAN_REVIEW", "reason": "secret"},
    ]
    assert plain_reasons(rules) == [
        "Some required details are missing or unclear.",
        "It must be checked together with your other recent purchases.",
        _FALLBACK,
    ]


# --- only the reasons for where the request stands (demo rehearsal, 2026-12-03) ---------------


def test_a_blocked_request_lists_only_what_blocked_it() -> None:
    rules = [
        {"rule_id": "POL-002", "outcome": "HUMAN_REVIEW", "reason": "Amount needs Manager approval."},
        {"rule_id": "POL-006", "outcome": "BLOCK", "reason": "Category 'WEAPONS' is prohibited."},
    ]
    assert plain_reasons(rules, RequestStatus.BLOCKED) == [
        "This kind of item cannot be bought through company purchasing."
    ]
    # Reviewers and other statuses still get every reason.
    assert len(plain_reasons(rules)) == 2


def test_waiting_for_an_answer_lists_only_the_missing_details() -> None:
    rules = [
        {"rule_id": "POL-001", "outcome": "HUMAN_REVIEW", "reason": "missing: estimated_total"},
        {"rule_id": "POL-007", "outcome": "HUMAN_REVIEW", "reason": "budget unknown"},
        {"rule_id": "POL-900", "outcome": "HUMAN_REVIEW", "reason": "data missing"},
    ]
    assert plain_reasons(rules, RequestStatus.NEEDS_CLARIFICATION) == [
        "Some required details are missing or unclear."
    ]


def test_a_request_that_could_not_be_read_lists_only_the_person_check() -> None:
    # Manual test R2-1: specialist and budget reasons appeared although nothing was read.
    rules = [
        {"rule_id": "POL-001", "outcome": "HUMAN_REVIEW", "reason": "missing: everything"},
        {"rule_id": "POL-003", "outcome": "HUMAN_REVIEW", "reason": "category unknown"},
        {"rule_id": "POL-007", "outcome": "HUMAN_REVIEW", "reason": "budget unknown"},
        {"rule_id": "POL-900", "outcome": "HUMAN_REVIEW", "reason": "extraction failed"},
    ]
    assert plain_reasons(rules, RequestStatus.NEEDS_VERIFICATION) == [_PLAIN[("POL-900", None)]]
    assert len(plain_reasons(rules)) == 4  # reviewers still see every reason


def test_a_status_without_its_rule_falls_back_to_every_reason() -> None:
    # Never an empty explanation: if the expected rule is absent, show all of them.
    rules = [{"rule_id": "POL-900", "outcome": "HUMAN_REVIEW", "reason": "x"}]
    assert plain_reasons(rules, RequestStatus.BLOCKED) == [_PLAIN[("POL-900", None)]]
    assert plain_reasons(rules, RequestStatus.NEEDS_CLARIFICATION) == [_PLAIN[("POL-900", None)]]


def test_blocked_prohibited_item_through_the_api(
    client: TestClient, ai: ScriptedAI, employee: User
) -> None:
    text = "Please buy 1 pistol for the gate guard, Rs 250,000, the old one was stolen."
    values = {"item_description": "pistol", "quantity": 1, "estimated_total": "250000", "currency": "PKR", "item_category": "WEAPONS", "business_justification": "for the gate guard"}
    evidence = {"item_description": "pistol", "quantity": "1 pistol", "estimated_total": "Rs 250,000", "currency": "Rs", "item_category": "pistol", "business_justification": "for the gate guard"}
    from app.services.extraction import scripted_reply

    body = submit(client, ai, (text, scripted_reply(values, evidence)))
    assert body["status"] == "BLOCKED"
    assert body["reasons"] == ["This kind of item cannot be bought through company purchasing."]
