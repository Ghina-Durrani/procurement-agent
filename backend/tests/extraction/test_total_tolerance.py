"""D-071: a 10 % tolerance on the total check, the higher amount for the rules, and the
requester's latest one-field answer applied by code. Local fake model only.
"""
from decimal import Decimal
from typing import Any

from app.policy import ExtractionStatus, PolicyOutcome
from app.services.evaluation import load_context
from app.services.evaluation.cases import load_dataset
from app.services.evaluation.system_b import run_system_b
from app.services.extraction import (
    FakeLLMClient,
    FieldStatus,
    extract_request,
    known_categories,
    scripted_reply,
)

CONTEXT = load_context()
CH011 = {case.case_id: case for case in load_dataset("challenge", for_scoring=False)}["CH-011"]
CONTINUE, REVIEW = PolicyOutcome.CONTINUE, PolicyOutcome.HUMAN_REVIEW
PRESENT, CONFLICTING = FieldStatus.PRESENT, FieldStatus.CONFLICTING


def _webcams(price: str, total: str, *, total_status: str = "PRESENT") -> tuple[str, str]:
    """The request text and a reply for '10 webcams at Rs <price> each, total Rs <total>'."""
    text = f"Order 10 webcams at Rs {price} each for the remote team, total Rs {total}."
    values: dict[str, Any] = {
        "item_description": "webcams",
        "quantity": 10,
        "estimated_total": total.replace(",", ""),
        "currency": "PKR",
        "item_category": "IT_HARDWARE",
        "business_justification": "for the remote team",
    }
    evidence = {
        "item_description": "webcams",
        "quantity": "10 webcams",
        "estimated_total": f"total Rs {total}",
        "currency": "Rs",
        "item_category": "webcams",
        "business_justification": "for the remote team",
    }
    reply = scripted_reply(
        values,
        evidence,
        unit_price={"status": "PRESENT", "value": price.replace(",", ""), "evidence": f"Rs {price} each"},
    )
    if total_status != "PRESENT":
        reply = reply.replace(
            f'"estimated_total": {{"status": "PRESENT", "value": "{values["estimated_total"]}"',
            f'"estimated_total": {{"status": "{total_status}", "value": null',
        )
        assert total_status in reply
    return text, reply


def _extract(text: str, reply: str, answers: dict[str, str] | None = None):  # type: ignore[no-untyped-def]
    config = CONTEXT.policy_config
    return extract_request(
        text,
        FakeLLMClient([reply]),
        categories=known_categories(config),
        required_fields=config.fields_to_collect(),
        answers=answers,
    )


def _decide(text: str, reply: str):  # type: ignore[no-untyped-def]
    return run_system_b(CH011.model_copy(update={"request_text": text}), FakeLLMClient([reply]), CONTEXT)


# --- 10 % tolerance and the higher amount --------------------------------------------------


def test_difference_within_ten_percent_is_accepted() -> None:
    result = _extract(*_webcams("4,000", "38,000"))  # 40,000 calculated: 5 % apart
    assert result.fields["estimated_total"].status is PRESENT
    assert result.field_conflicts == {}


def test_rules_use_the_higher_calculated_amount() -> None:
    # 10 × 5,100 = 51,000 but "total 48,000": within 10 %, yet over the 50,000 manager limit.
    text, reply = _webcams("5,100", "48,000")
    result = _extract(text, reply)
    assert result.fields["estimated_total"].value == Decimal("48000")  # kept as written
    assert result.total_for_rules == Decimal("51000")
    decision = _decide(text, reply)
    assert "POL-002" in decision.triggered_rules  # manager approval: the lower total did not avoid it


def test_a_higher_stated_total_is_used_as_written() -> None:
    result = _extract(*_webcams("4,000", "42,000"))
    assert result.calculated_total is None
    assert result.total_for_rules == Decimal("42000")


def test_difference_above_ten_percent_still_goes_to_review() -> None:
    text, reply = _webcams("4,000", "35,000")  # 12.5 % apart: the CH-011 case
    result = _extract(text, reply)
    assert result.fields["estimated_total"].status is CONFLICTING
    assert "35,000 PKR does not match 10 × 4,000 = 40,000 PKR" in result.field_conflicts["estimated_total"]
    assert _decide(text, reply).decision is REVIEW


# --- the model marked the total CONFLICTING itself -----------------------------------------


def test_code_explains_a_mismatch_the_model_already_flagged() -> None:
    result = _extract(*_webcams("4,000", "35,000", total_status="CONFLICTING"))
    assert result.fields["estimated_total"].status is CONFLICTING
    assert "10 × 4,000 = 40,000" in result.field_conflicts["estimated_total"]


def test_small_difference_the_model_flagged_still_gets_a_clear_question() -> None:
    # The model may flag a 6 % difference despite the prompt; code never relaxes its conflict,
    # but explains it, so the question shows the amounts (live test 2026-12-05, T2).
    result = _extract(*_webcams("5,100", "48,000", total_status="CONFLICTING"))
    assert result.fields["estimated_total"].status is CONFLICTING
    assert "48,000 PKR does not match 10 × 5,100 = 51,000 PKR" in result.field_conflicts["estimated_total"]


def test_model_conflict_with_matching_amounts_gets_no_amount_note() -> None:
    result = _extract(*_webcams("4,000", "40,000", total_status="CONFLICTING"))
    assert result.fields["estimated_total"].status is CONFLICTING
    assert result.field_conflicts == {}


# --- the requester's latest one-field answer -------------------------------------------------


def _with_answers(*answers: str) -> str:
    text = CH011.request_text
    for number, answer in enumerate(answers, start=1):
        text += (
            f"\n\nFollow-up questions (round {number}): What is the correct total?\n"
            f"Requester's answer: {answer}"
        )
    return text


def test_latest_answer_replaces_the_conflicting_total() -> None:
    _, reply = _webcams("4,000", "35,000", total_status="CONFLICTING")
    result = _extract(_with_answers("35000", "40000"), reply, {"estimated_total": "40000"})
    assert result.status is ExtractionStatus.VALID
    assert result.fields["estimated_total"].status is PRESENT
    assert result.fields["estimated_total"].value == Decimal("40000")
    assert result.field_conflicts == {}  # 10 × 4,000 = 40,000 now matches


def test_answer_that_still_disagrees_is_checked_again() -> None:
    _, reply = _webcams("4,000", "35,000")
    result = _extract(_with_answers("35000"), reply, {"estimated_total": "35000"})
    assert result.fields["estimated_total"].status is CONFLICTING


def test_answer_with_two_amounts_is_left_to_the_model() -> None:
    _, reply = _webcams("4,000", "35,000", total_status="CONFLICTING")
    answer = "either 35000 or 40000"
    result = _extract(_with_answers(answer), reply, {"estimated_total": answer})
    assert result.fields["estimated_total"].status is CONFLICTING


def test_answer_not_in_the_text_is_ignored() -> None:
    _, reply = _webcams("4,000", "35,000", total_status="CONFLICTING")
    result = _extract(CH011.request_text, reply, {"estimated_total": "40000"})
    assert result.fields["estimated_total"].status is CONFLICTING


def test_quantity_answer_must_be_a_whole_number() -> None:
    _, reply = _webcams("4,000", "40,000")
    text = _with_answers("2.5")
    result = _extract(text, reply, {"quantity": "2.5"})
    assert result.fields["quantity"].value == 10
