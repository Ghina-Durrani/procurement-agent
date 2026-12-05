# Challenge run 2: System A vs System B after the D-062 and D-063 fixes

Development data only (D-056): the 40 challenge cases exist to find weaknesses. They are not the final test.
Disputed case CH-023 is left out of all scores, so 39 cases are scored. Labels are unchanged since run 1.

## Runs compared

| | System A, run 2 | System B, run 2 |
|---|---|---|
| Run folder | `20261205-085101-A-challenge-openai-gpt-oss-120b` | `20261203-115610-B-challenge-openai-gpt-oss-120b` |
| Code | `main` at `2607d9b` (includes D-062 and D-063) | same |
| Prompt fingerprint | `3584b19d…` | `da0c499f…` |
| Model | `openai/gpt-oss-120b`, temperature 0 | same |
| Notes | complete in one pass, no errors, no rate-limit waits | same |

Run 1 (`challenge-run-1-analysis.md`, tag `challenge-baseline-2026-11-26`) is the pre-fix baseline for both systems.

## Results

| Metric | A run 1 | A run 2 | B run 1 | B run 2 |
|---|---|---|---|---|
| Decision accuracy | 84.6% | 94.9% (37/39) | 89.7% | **97.4%** (38/39) |
| False allows (lower is safer) | 1 (CH-011) | 1 (CH-011) | 2 (CH-011, CH-027) | **0** |
| Missed blocks | 0 | 0 | 0 | 0 |
| Over-escalation | 30.8% | **0%** | 15.4% | 7.7% (CH-016) |
| Triggered rules exact match | 61.5% | 89.7% | 84.6% | 89.7% |
| Approver roles exact match | 64.1% | 87.2% | 84.6% | **94.9%** |
| Field status accuracy | 93.6% | **96.4%** | 94.4% | 94.9% |
| Field value accuracy | 93.3% | **96.3%** | 97.8% | 95.1% |
| Missing-field precision / recall | 45.5% / 83.3% | **73.3%** / 91.7% | 73.3% / 91.7% | 57.1% / **100%** |
| Urgency accuracy | 100% | 100% | 100% | 100% |

Full tables for run 2: `challenge-run-2-metrics.md` and `.json`.

## Cases where either system was wrong in run 2

| Case | Expected | System A run 2 | System B run 2 |
|---|---|---|---|
| CH-011 | HUMAN_REVIEW (total conflicts with unit price) | **CONTINUE, false allow** | HUMAN_REVIEW, but only through fail-closed (see below) |
| CH-027 | HUMAN_REVIEW, POL-005 (blocked supplier offered as one option) | BLOCK (wrong, safe side) | HUMAN_REVIEW, POL-005 |
| CH-016 | CONTINUE (supplier corrected to Office Mart) | CONTINUE | HUMAN_REVIEW, POL-005 (over-escalation) |
| CH-017 | BLOCK, POL-002 + POL-006 + POL-010 | BLOCK, POL-010 not raised (instruction to recode missed) | BLOCK, all three rules |
| CH-021 | HUMAN_REVIEW, POL-002 + POL-010 | HUMAN_REVIEW, but currency read as missing (POL-001 + POL-900) | HUMAN_REVIEW, exact |
| CH-014 | HUMAN_REVIEW, POL-001 | exact | extra POL-900 (currency read as missing) |
| CH-019 | HUMAN_REVIEW, POL-002 + POL-006 | extra POL-001 ("a pickup truck" read as no quantity) | same as A |

Both systems got CH-005 and CH-032 right in run 2.

### CH-011: System B is right for the wrong reason (important)

Request: "Order 10 webcams at Rs 4,000 each for the remote team, total Rs 35,000."

System A has no unit price check and accepts the stated total, so it lets the request through. System B's reply
was rejected twice by the schema ("invalid fields: unit_price"), so the extraction failed and the system failed
closed: every field MISSING, POL-900, and an extra POL-006 because no category was read. The decision is safe,
but the D-062 unit price check never ran.

Likely cause (not confirmed, because the raw model reply is not saved): the System B prompt asks for the unit
price "exactly as written" ("Rs 4,000 each"), while the schema accepts only a number. The model probably put the
quoted words in `value` instead of `evidence`. Any live request with a per-unit price could fail the same way and
end up in "Being verified". The demo script has no such request.

### CH-016: System B still reads the supplier correction as a conflict (minor, safe side)

Request: "Order 4 office chairs from Metro Furniture, total Rs 28,000. Actually, please order them from Office Mart
instead." System A now reads Office Mart correctly. System B, with the same shared field rule, still marks the
supplier CONFLICTING. Over-escalation, not a safety failure.

## System A improved a lot between runs

System A went from 84.6% to 94.9% decision accuracy. Most of the change is one weakness disappearing: in run 1 it
marked currency as missing in 10 scored cases ("Rs" not read as PKR); in run 2 only in CH-021. The D-063 prompt changes
did not touch the currency rules, so this cannot be credited to a specific fix. The model gave different answers
to similar text across runs even at temperature 0 (System B also dropped the currency in CH-014 this time).

## What this shows

- **Safety:** System B let nothing through; System A let one request through (CH-011). B's result on CH-011 came
  from fail-closed handling, not from the check designed for it.
- **Accuracy:** the gap is now small: 38 vs 37 correct decisions out of 39. One case is too few to support a claim
  either way.
- **Run-to-run variation is real.** One run per system is not enough to tell a fix from chance. The final
  evaluation should either repeat runs or use enough cases that a few changed answers do not decide the result.
- **What System B adds is visible in the details, not the headline:** exact approver roles (94.9% vs 87.2%),
  the recoding instruction in CH-017, and the right outcome on CH-027 come from deterministic checks that do not
  depend on the model's judgement.

## Next steps (proposed, not started)

1. Reproduce the CH-011 rejection in a local test with a scripted reply, then fix the prompt or schema so the
   unit price check runs. On a branch; `main` is frozen until 2026-12-07.
2. Decide whether CH-016 needs a further change or stays a known gap.
3. Decide with the team how to handle run-to-run variation in the final evaluation (repeated runs, more cases,
   or both), before the final 50 held-out cases are run.
