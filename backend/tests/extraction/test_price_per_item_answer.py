"""D-071 (7): an answer to "what is the total?" that gives a price per item or per period.

Code multiplies the requester's own quantity and price, or fails closed when either is
unclear; it never takes a price per item as the total. Local fake model only.
"""
from decimal import Decimal
from typing import Any

from app.services.evaluation import load_context
from app.services.extraction import (
    FakeLLMClient,
    FieldStatus,
    extract_request,
    known_categories,
    scripted_reply,
)
from app.services.intake.clarification import build_questions

CONTEXT = load_context()
PRESENT, CONFLICTING = FieldStatus.PRESENT, FieldStatus.CONFLICTING
REQUEST = "Need 5 laptops for the new hires by Friday"


def _text(answer: str) -> str:
    return (
        f"{REQUEST}\n\nFollow-up questions (round 1): What is the estimated total cost?\n"
        f"Requester's answer: {answer}"
    )


def _reply(*, quantity: int | None = 5, unit_price: dict[str, Any] | None = None) -> str:
    """The model read the quantity (or not) and, as in case B, no total and no unit price."""
    values: dict[str, Any] = {
        "item_description": "laptops",
        "quantity": quantity,
        "estimated_total": None,
        "currency": "PKR",
        "item_category": "IT_HARDWARE",
        "business_justification": "for the new hires",
    }
    evidence = {
        "item_description": "laptops",
        "quantity": "5 laptops" if quantity is not None else None,
        "currency": "Rs",
        "item_category": "laptops",
        "business_justification": "for the new hires",
    }
    extra = {"unit_price": unit_price} if unit_price is not None else {}
    return scripted_reply(values, evidence, **extra)


def _extract(answer: str, reply: str | None = None):  # type: ignore[no-untyped-def]
    config = CONTEXT.policy_config
    return extract_request(
        _text(answer),
        FakeLLMClient([reply or _reply()]),
        categories=known_categories(config),
        required_fields=config.fields_to_collect(),
        answers={"estimated_total": answer},
    )


def test_price_each_is_multiplied_by_the_quantity() -> None:
    # Case B: the model missed the unit price; code must not take 120,000 as the total.
    result = _extract("Rs 120,000 each")
    total = result.fields["estimated_total"]
    assert total.status is PRESENT
    assert total.value == Decimal("600000")
    assert result.total_for_rules == Decimal("600000")
    assert result.calculated_total == Decimal("600000")  # the page shows 5 Ã— 120,000
    assert result.field_conflicts == {}


def test_other_ways_of_saying_per_item() -> None:
    for answer, expected in [
        ("Rs 2,500 per unit", "12500"),
        ("Rs 900 a piece", "4500"),
        ("Rs 4,000/unit", "20000"),
        ("about 10k per laptop", "50000"),
        ("Rs 3,000 apiece", "15000"),
    ]:
        result = _extract(answer)
        assert result.fields["estimated_total"].value == Decimal(expected), answer


def test_quantity_repeated_in_the_answer_is_not_a_second_price() -> None:
    result = _extract("5 laptops, Rs 120,000 each")
    assert result.fields["estimated_total"].value == Decimal("600000")


def test_model_reading_the_same_unit_price_agrees() -> None:
    # Case A: the model also read the unit price; both readings agree, so no conflict.
    unit_price = {"status": "PRESENT", "value": "120000", "evidence": "Rs 120,000 each"}
    result = _extract("Rs 120,000 each", _reply(unit_price=unit_price))
    assert result.fields["estimated_total"].value == Decimal("600000")
    assert result.field_conflicts == {}


def test_missing_quantity_fails_closed_with_a_clear_question() -> None:
    result = _extract("Rs 120,000 each", _reply(quantity=None))
    assert result.fields["estimated_total"].status is CONFLICTING
    assert "price per item" in result.field_conflicts["estimated_total"]
    questions = build_questions(["estimated_total"], result.field_conflicts)
    assert questions[0]["question"].startswith("Your answer gives a price per item")
    assert questions[0]["question"].endswith("What is the correct total?")


def test_a_different_quantity_in_the_answer_fails_closed() -> None:
    # "6 laptops" disagrees with the 5 read before: two amounts remain, so nothing is guessed.
    result = _extract("6 laptops, Rs 120,000 each")
    assert result.fields["estimated_total"].status is CONFLICTING


def test_two_prices_fail_closed() -> None:
    result = _extract("Rs 110,000 or 120,000 each")
    assert result.fields["estimated_total"].status is CONFLICTING


def test_amount_per_period_is_not_a_total() -> None:
    for answer in ["Rs 50,000 per month", "Rs 50,000 monthly", "Rs 2,000 a day"]:
        result = _extract(answer)
        assert result.fields["estimated_total"].status is CONFLICTING, answer
        assert "per period" in result.field_conflicts["estimated_total"]


def test_a_plain_total_is_taken_as_before() -> None:
    result = _extract("Around Rs 600,000 in total")
    assert result.fields["estimated_total"].value == Decimal("600000")
    assert result.calculated_total is None  # nothing calculated, so no extra row on the page
    assert result.field_conflicts == {}


def test_maira_pair_each_versus_plain_number() -> None:
    # Asked for in Maira's review (2026-12-05): the same number, with and without "each".
    each = _extract("Rs 120,000 each")
    plain = _extract("120000")
    assert each.fields["estimated_total"].value == Decimal("600000")  # 5 × 120,000
    assert plain.fields["estimated_total"].value == Decimal("120000")  # a total stays a total
    assert plain.calculated_total is None


def test_price_and_matching_total_in_one_answer() -> None:
    # Manual test round 3 (live, 2026-12-05): a clear answer was asked again.
    result = _extract("500 each so basically 2500 total. currency is pkr")
    assert result.fields["estimated_total"].value == Decimal("2500")
    assert result.field_conflicts == {}
    assert result.calculated_total == Decimal("2500")  # the page shows 5 × 500


def test_price_and_total_within_tolerance_use_the_higher_amount() -> None:
    result = _extract("Rs 120,000 each, about 580,000 in total")  # 5 × 120,000 = 600,000
    assert result.fields["estimated_total"].value == Decimal("580000")  # kept as written
    assert result.total_for_rules == Decimal("600000")


def test_price_and_total_that_disagree_are_asked_again() -> None:
    result = _extract("500 each so 3000 total")  # 5 × 500 = 2,500: 20 % apart
    assert result.fields["estimated_total"].status is CONFLICTING
