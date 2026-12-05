"""A unit price written as words ("Rs 4,000 each") must not throw the whole reply away.

Live test on 2026-12-05 (challenge run 2, CH-011): every request with a per-unit price came
back "Being verified" with all fields MISSING, because the reply failed validation on
unit_price alone. The unit price is only a helper for the total check, so a problem with it
stays inside that check: one clear amount is read, anything else sends the total to a person.
Local fake model only.
"""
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

VALUES: dict[str, Any] = {
    "item_description": "webcams",
    "quantity": 10,
    "estimated_total": "35000",
    "currency": "PKR",
    "item_category": "IT_HARDWARE",
    "business_justification": "for the remote team",
}
EVIDENCE = {
    "item_description": "webcams",
    "quantity": "10 webcams",
    "estimated_total": "total Rs 35,000",
    "currency": "Rs",
    "item_category": "webcams",
    "business_justification": "for the remote team",
}
MISMATCH_TEXT = CH011.request_text  # "... at Rs 4,000 each ..., total Rs 35,000."
MATCH_TEXT = "Order 10 webcams at Rs 4,000 each for the remote team, total Rs 40,000."


def _reply(price_value: str, price_quote: str = "Rs 4,000 each", total: str = "35000") -> str:
    values = {**VALUES, "estimated_total": total}
    evidence = {**EVIDENCE, "estimated_total": f"total Rs {int(total):,}"}
    price = {"status": "PRESENT", "value": price_value, "evidence": price_quote}
    return scripted_reply(values, evidence, unit_price=price)


def _extract(text: str, reply: str):  # type: ignore[no-untyped-def]
    config = CONTEXT.policy_config
    return extract_request(
        text,
        FakeLLMClient([reply]),
        categories=known_categories(config),
        required_fields=config.fields_to_collect(),
    )


def _decide(text: str, reply: str):  # type: ignore[no-untyped-def]
    case = CH011.model_copy(update={"request_text": text})
    return run_system_b(case, FakeLLMClient([reply]), CONTEXT)


def test_written_unit_price_keeps_the_reply_and_finds_the_mismatch() -> None:
    result = _extract(MISMATCH_TEXT, _reply("Rs 4,000 each"))
    assert result.status is ExtractionStatus.VALID
    assert result.fields["quantity"].value == 10
    assert result.fields["estimated_total"].status is FieldStatus.CONFLICTING
    assert "10 × 4,000 = 40,000" in result.field_conflicts["estimated_total"]


def test_written_unit_price_mismatch_goes_to_review_for_the_total_only() -> None:
    result = _decide(MISMATCH_TEXT, _reply("Rs 4,000 each"))
    assert result.decision is REVIEW
    assert result.triggered_rules == ["POL-001", "POL-900"]  # the CH-011 label


def test_written_unit_price_with_matching_total_continues() -> None:
    result = _decide(MATCH_TEXT, _reply("Rs 4,000 each", total="40000"))
    assert result.decision is CONTINUE
    assert result.triggered_rules == []


def test_written_unit_price_with_a_multiplier_is_read() -> None:
    text = "Order 10 webcams at Rs 4k each for the remote team, total Rs 35,000."
    result = _extract(text, _reply("4k each", price_quote="Rs 4k each"))
    assert result.status is ExtractionStatus.VALID
    assert "10 × 4,000" in result.field_conflicts["estimated_total"]


def test_two_amounts_in_the_unit_price_send_the_total_for_checking() -> None:
    text = "Order 10 webcams at Rs 4,000 or Rs 4,500 each for the remote team, total Rs 35,000."
    result = _extract(text, _reply("Rs 4,000 or Rs 4,500 each", price_quote="Rs 4,000 or Rs 4,500 each"))
    assert result.status is ExtractionStatus.VALID
    assert result.fields["estimated_total"].status is FieldStatus.CONFLICTING
    assert "could not be read" in result.field_conflicts["estimated_total"]


def test_unreadable_unit_price_needs_real_words_from_the_request() -> None:
    # A made-up quote cannot force a review either: it is ignored like any invented evidence.
    text = "Order 10 webcams for the remote team, total Rs 35,000."
    result = _decide(text, _reply("about four or five thousand", price_quote="four or five thousand each"))
    assert result.decision is CONTINUE


def test_unit_price_given_as_a_number_still_works() -> None:
    result = _decide(MISMATCH_TEXT, _reply("4000"))
    assert result.decision is REVIEW
    assert result.triggered_rules == ["POL-001", "POL-900"]  # the CH-011 label
