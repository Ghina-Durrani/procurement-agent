# Project Status

Living progress record. Update it when a task changes state. Do not mark a task Done unless its acceptance criteria and tests are satisfied and the checks were actually run. **Module 1 works end to end (FYP-I):** sign-in, request submission, AI extraction, policy decision, clarification, human review, withdraw and audit history are joined in one application on `main` and tried in a real browser. Later modules (supplier sourcing onwards) are not built yet (section 3.4).

**Last audit:** 2026-11-24 (D-057), updated the same day when the first vertical slice was finished (tasks 1 to 4). Branch `feat/extraction-slice` was **merged into `main` on 2026-12-03** (team agreed, D-046); new work starts from `main`. **Refreshed on 2026-12-05** so every section matches the merged code (sections 1 to 8 had fallen behind the change log). Latest checks are in section 5.1; the real-model runs in section 4 were run on Maira's laptop.

## 1. Agreed roadmap from here (D-057)

The team built the uncertain parts first on purpose: the policy engine, the AI extraction and the System A vs System B experiment. That work is kept. From now on the order is:

1. Finish the 40-case challenge experiment for both systems (development data).
2. Analyse the results; find real safety or correctness failures.
3. Fix critical failures only. Record minor limitations instead of tuning prompts again and again.
4. Build the **first vertical slice** (below).
5. Grow it into the full procurement workflow, one slice at a time.
6. Run the 50 held-out test cases **once, near the end**, after the research pipeline is integrated into the app and frozen.

No new development datasets, weaker-model experiments or major redesigns without discussing the need first.

**Where we are (2026-12-05):** steps 1 to 4 are done, and step 5 is done for Module 1: clarification, review queue and ladder, withdraw, real login, role-based display, reviewer questions, audit history, professional UI and the demo script, all merged into `main` on 2026-12-03 and rehearsed live with Groq. **Now:** FYP-I demo on 7 December (Haya: manual test rounds, clean database, slides). **Next module:** supplier sourcing, built by Maira on its own branch (`feat/sourcing-agent`) from `main`. Step 3 is now closed: challenge run 2 (both systems after D-062 and D-063) is done and recorded. Follow-up fixes from it (D-070 to D-072, plus D-071 (7) from Haya's review) were merged into `main` on 2026-12-05, before the demo, so the demo and the report use the final code. The final 50-case run stays near the end.

**First vertical slice (target of step 4).** Reuses the existing parts:
employee submits a request in a minimal React form → API receives it → database stores the original → Groq extraction → evidence checks → policy engine → decision, rule IDs and reasons saved → the employee opens the request and sees its status.

**Then, in later slices:** at most two clarification rounds with the requester; human review and approval as a separate workflow; audit history; proper request states and transitions. The wider FYP scope stays (`FYP_MASTER_CONTEXT.md` §6): supplier matching, RFQs, quotation extraction and comparison, Finance Agent, purchase orders and reporting, subject to Q-001.

## 2. Milestones (`TECH_STACK_AND_DECISIONS.md` §13)

| # | Milestone | State | Evidence / notes |
|---|---|---|---|
| 1 | Repository and environment audit | Done | 2026-11-05; re-audited 2026-11-24 |
| 2 | Environment baseline | Done | Backend and frontend checks pass; backend reaches PostgreSQL in tests. `docker compose up` was not run in the sandbox |
| 3 | Minimal data/API vertical slice | **Done (first slice)** | Tasks 1 to 4: React form → API → database → extraction (fake or live AI) → evidence checks → policy engine → decision and reasons saved → status page. Tried in a real browser on 2026-11-26 |
| 4 | Deterministic policy engine | Done | `backend/app/policy/`, 125 tests; not yet called by any app workflow |
| 5 | Extraction interface and provider | Done, integrated | Used by the app since slice task 3 (D-059). Clarification loop built 2026-11-28 (D-064), tested with the scripted fake AI only |
| 6 | Human review and audit | Done (Module 1) | Review queue and ladder (D-065), reviewer questions (D-068), request history and company audit log (D-069) |
| 7 | Minimal UI | Done (Module 1) | Sign-in, dashboard, new request, my requests, request details, review queue, audit log, change password; phone layout. Brand theme 2026-12-03 |
| 8 | Evaluation: System A vs System B | In progress | Dev run 1 done; challenge run in progress; final 50-case run waits until near the end (D-057) |
| 9 | Demo and report readiness | In progress | `docs/DEMO_SCRIPT.md` (10 scenes, live-rehearsed 2026-12-03); slides ready; manual test rounds and a clean database before 7 December; report, SRS and SDS not started |

## 3. Component status

### 3.1 Implemented and tested

Everything below is on `main`: rows that say "branch" were built on `feat/extraction-slice`, merged on 2026-12-03 (D-046).

| Component | Where | Tests | Notes |
|---|---|---|---|
| Backend foundation: `create_app()`, `/health`, typed settings with `SecretStr`, database connection layer | `main` | 6 | Docs hidden outside development (D-021) |
| Database schema: 19 tables, 6 Alembic migrations, SQLAlchemy models, append-only triggers on `policy_evaluations` and `audit_events` | `main` (`83f32bc`, Ghina) | 126 (`tests/db`, need PostgreSQL) | Run on PostgreSQL 16 in the sandbox; not confirmed on teammates' machines. D-037 and D-038 still need team approval |
| Policy engine: POL-001 to POL-010 and POL-900; checkpoints `INTAKE`, `PRE_PO`, `APPROVAL`; precedence BLOCK > HUMAN_REVIEW > CONTINUE; examples C01 to C25 | up to D-040 on `main`, the rest on the branch | 125 (`tests/policy`) | Pure code: no database, AI or clock |
| Configurable reason for buying: required above 50,000 PKR or for a claimed emergency; otherwise optional (`conditionally_required_fields`) | branch | in `tests/policy` | D-053, D-054 |
| Extraction agent `extraction-v1`: status, value and exact evidence per field; one call to Groq `openai/gpt-oss-120b` through an OpenAI-style client; one retry on broken JSON; rate-limit retry wrapper | branch | 185 (`tests/extraction`) | D-043, D-044, D-008 |
| Safeguards: evidence checks; category classified by the AI from the item and kept only if backed by the item words; AI-reported instructions (quote checked by code) and a fixed word list, both feeding POL-010 | branch | in `tests/extraction` | D-051, D-052, D-053. Word lists frozen at `a863a76` |
| Priority step: urgency signal plus deadline → proposed priority and a "due soon" tag | branch | 50 (`tests/urgency`) | D-049 |
| Evaluation framework: System A (AI decides from rules in its prompt), System B runner (the product pipeline), `run`, `check_cases` and `metrics` commands, resumable runs, prompt fingerprints, one final run per system | branch | 122 (`tests/evaluation`) | D-045, D-047, D-050 |
| Evaluation data: 80 main cases (30 dev verified by Maira, 50 test draft, split locked); 40 challenge cases (39 machine-validated, 1 disputed); independent reference version of the rules used to check labels | branch | in `tests/evaluation` | D-047, D-056 |
| Request intake API (slice task 1): `POST /api/v1/requests` (201, original text saved unchanged, status `RECEIVED`, one `REQUEST_RECEIVED` audit event in the same transaction), `GET /api/v1/requests/{id}` and `GET /api/v1/requests` (own requests only, `{items, total}`); standard error envelope for every error; development-only current user (D-058) and demo seed command | branch (`app/api/`, `app/core/errors.py`, `app/schemas/`, `app/services/intake/`) | 19 (`tests/api`, need PostgreSQL) + 4 (`tests/test_errors.py`) | Cross-company and colleague reads give 404; client cannot set organization, requester or status. Also run against a live server on 2026-11-24. No AI call yet |
| Processing in the app (slice task 3): after saving, the System B pipeline runs (one extraction call, evidence checks, priority, company facts from the database, policy engine) and saves the extraction, the policy evaluation with its exact input, the request columns, the status and two audit events; failures save a fail-closed decision. `EXTRACTION_MODE` fake (default, no tokens) or live (D-059) | branch (`app/services/intake/processing.py`, `company_facts.py`, `llm.py`) | 11 (`tests/api/test_request_processing.py`) + 6 (`tests/test_intake_llm.py`) | Tested outcomes: CONTINUE, missing amount, blocked supplier, manager approval, AI failure, no settings (no AI call), no budget, instructions in text, other company's supplier list. The AI is always a scripted fake in tests |
| Employee screens (slice tasks 2 and 4): `features/requests` with my requests, new request (React Hook Form + zod) and request details (decision with `PolicyOutcomeBadge`, reasons, missing details, what was read, which AI read it); React Query and react-router set up in `App.tsx`; API types generated from the real OpenAPI schema; `api-client.ts` reads the error envelope (Q-002); CORS (D-060) | branch (`frontend/src/features/requests/`, `src/types/api.generated.ts`) | 17 frontend tests (MSW; an unmocked request fails the test) | All untrusted text is rendered as plain text (tested). Checked against a live backend from the dev origin, and tried in a real browser on Maira's laptop (2026-11-26) |
| Clarification loop (D-064): fixed questions for the fields POL-001 reports, at most 2 rounds, then human review; `POST /api/v1/requests/{id}/clarifications`; re-extraction on the original plus answers; follow-up questions and answer form on the request details page | branch (`app/services/intake/clarification.py`, `features/requests/components/ClarificationPanel.tsx`) | 15 (`tests/api/test_clarification.py`, need PostgreSQL) + 5 frontend (`clarification.test.tsx`) | Scripted fake AI only. Tried against a running API in fake mode: questions saved, answer saved, then fail-closed `NEEDS_VERIFICATION` (expected, D-064 known limit). Not yet run with live Groq |
| Review queue (D-065): approvals opened per required role, management ladder plus exact specialist roles, approve/reject with server checks and POL-009 at the `APPROVAL` checkpoint, reject-only for unreadable or incomplete requests; review queue page, reviews on the request page, dev user switcher (`X-Demo-User`) | branch (`app/services/review/`, `app/api/v1/reviews.py`, `app/api/v1/dev.py`, `features/reviews/`, `features/users/`) | 16 (`tests/api/test_reviews.py`, need PostgreSQL) + 7 frontend | Tried against a running API in fake mode: manager refused on own request (POL-009, 403), procurement officer refused on a manager item (403), manager approved the employee's request, senior manager approved the manager's own request, unknown switcher user 401. Not yet tried in a browser |
| Login (D-011): email and password (Argon2id), database sessions in an HttpOnly SameSite=Strict cookie (30 min idle, 8 h max), sign-out, 5 wrong passwords pause sign-in for 15 min, one message for every failure, Origin check on every POST, security headers; sign-in page, route guard, user menu with sign-out, Vite proxy; dev user switcher and `X-Demo-User` removed; change password (current password asked again, NIST/OWASP rules, other sessions end) with toast | branch (`app/services/auth/`, `app/api/v1/auth.py`, `app/core/security.py`, migration 0007, `features/auth/`) | 32 (`tests/api/test_auth.py`) + 20 (`tests/api/test_change_password.py`), need PostgreSQL; 16 + 6 frontend (`auth.test.tsx`, `change-password.test.tsx`); every API test now signs in through a real session | Tried against the running servers through the Vite proxy on 2026-12-01: 14 of 14 live checks passed (sign-in, wrong password, unknown email, cookie flags, sign-out ends the old cookie, manager queue, POST without or with a foreign Origin refused, headers). Login clicked through in a browser by Haya on 2026-12-01. Change password: 10 of 10 live checks (wrong current, common, email in password, other device signed out, old password refused, new works) |
| Role-based display (D-067): requesters get status and fixed plain-language reasons, never rule IDs, limits, totals or which AI read it (left out on the server); reviewers (roles named in the company settings) also get the full decision; `can_review` on `/me`; review queue link and page for reviewers only | branch (`app/services/intake/visibility.py`, `schemas/requests.py`, `features/requests/components/DecisionPanel.tsx`, `features/auth/RequireReviewer.tsx`) | 10 (`tests/api/test_visibility.py`, raw API answers checked) + pipeline tests now read the decision as reviewers do (`tests/api/decision_helpers.py`); frontend 3 new | 8 of 8 live checks on 2026-12-01: `can_review` right for all 5 demo users; none of the employee's 7 requests shows a rule ID or limit; manager queue keeps full details |
| Reviewer asks for more details (D-068): third action next to approve and reject; same server checks; question becomes a clarification round (max 2 in total) with the reviewer's name; answer re-runs the pipeline and opens a new review | branch (`app/services/review/service.py`, `features/reviews/components/ReviewItemCard.tsx`) | 9 (`tests/api/test_more_details.py`) + 3 frontend | 12 of 12 live checks on 2026-12-02 (with the next row) |
| Audit history (D-069): request history for the requester (plain) and reviewers (details); company audit log for auditors (procurement officer, most senior approver) with filter and pages | branch (`app/services/audit/`, `app/api/v1/audit.py`, `features/audit/`) | 7 (`tests/api/test_audit_history.py`) + 7 frontend | Live: history in order, no details for the employee, details for the manager, log refused to employee and manager, shown to senior manager with sign-ins |
| Professional UI (step 3 of the FYP-I plan): sidebar layout with role-based links and a review count, mobile top bar with menu; dashboard (`/`) with my requests by status (`GET /api/v1/requests/stats`, own requests only), a banner when my answer is needed, reviewers' waiting count and the latest five; colour-plus-icon status badges; requests table with pages (`/requests`), cards on phones; confirm dialogs for approve and withdraw; toasts for submit, answer, withdraw and review actions | branch (`features/shell/`, `features/dashboard/`, `features/requests/components/StatusBadge.tsx`, `components/domain/ConfirmDialog.tsx`) | 3 backend (`tests/api/test_request_stats.py`) + 9 frontend | Live: stats for employee and manager are their own only; all pages load through the proxy. JS bundle 570 kB (177 kB gzip): Vite warns above 500 kB; code splitting can come later |
| Frontend scaffold: React 19, Vite 8, TS strict, Tailwind 4, shadcn/ui base components, `PolicyOutcomeBadge`, `apiRequest` client, lint and format rules | `main` | 3 | Checks re-run 2026-11-24 |

### 3.2 Implemented but not integrated

Each part below works and is tested **on its own**. No application workflow connects them yet.

- ~~**Live AI in the app.**~~ Run against real Groq in the live rehearsal on 2026-12-03 (all ten demo scenes passed).
- **Schema tables for later steps:** quotations, purchase orders and the rest exist but no app code uses them yet.

### 3.3 In progress

- **40-case challenge experiment:** System B run 1 finished on Maira's laptop on 2026-11-24, but from CH-032 Groq's free daily token limit (200,000 tokens) was reached: CH-032, 034, 036, 038 and 040 never got a model answer and ended in fail-closed `HUMAN_REVIEW` (confirmed: `LLMRateLimited` errors, 34 rate-limit waits). Its scores (84.6% decision accuracy) are therefore **not a clean estimate** and are not reported as results. Plan: run System A alone on a day with fresh allowance, then a fresh full System B run; the run folder stays on Maira's laptop as a record.
- **50 held-out test labels:** still draft. They must be verified before the final run near the end.
- **Supplier sourcing (next module):** Maira, on `feat/sourcing-agent` from `main`. Not merged into `main` before the 7 December demo.
- ~~**Follow-up fixes from challenge run 2.**~~ Merged into `main` on 2026-12-05 with the team's agreement: D-070 unit price written as words, D-071 10 % total tolerance, higher amount for the rules and latest follow-up answer, D-071 (7) a price per item as the answer to the total question, D-072 amount used for approval on the request page. Tried live on Maira's and Haya's laptops. A later System B run uses the new prompt fingerprint `65147465`.
- **D-037 / D-038 (schema) approval:** schema is on `main`, approval still PROPOSED.

### 3.4 Not started

- README for a fresh setup on a teammate's laptop (Ghina).
- Clean demo database the day before the demo (live rehearsal itself is done, 2026-12-03).
- Later modules: supplier matching, RFQs, quotation extraction and comparison, Finance Agent, purchase orders, reporting. Some have tables (D-038) but no logic.

## 4. Experiments and results

| Run | Data | Model | State | Result |
|---|---|---|---|---|
| Live check T1 to T6 | 6 synthetic requests | Groq `openai/gpt-oss-120b` | Done (2026-11-22/23, Maira's laptop) | Found two prompt problems (category left empty; "categorise as..." obeyed), fixed by D-052. After the fixes all 6 matched the expected answers |
| **Dev run 1** | 30 verified dev cases | same, for both systems | **Done and recorded** (2026-11-23, code `dc9be8c`) | Both systems 30/30 correct decisions, 0 false allows. System B better on rule lists (93.3% vs 90.0%), field status (97.0% vs 94.7%) and field values (95.6% vs 92.1%); System A better on urgency (100% vs 96.7%). Files in `evaluation/results/` |
| Challenge run 1 | 40 challenge cases (39 scored) | same, from tag `challenge-baseline-2026-11-26` | **Done and recorded** (2026-11-26) | B more accurate (89.7% vs 84.6%), half the over-escalation (15.4% vs 30.8%), far better rules and roles (84.6% vs 61.5%); false allows A 1 (CH-011), B 2 (CH-011, CH-027). Files and analysis in `evaluation/results/` (`challenge-run-1-*`). Both false allows fixed afterwards (D-062); see challenge run 2 |
| **Challenge run 2** | 40 challenge cases (39 scored) | same, `main` at `2607d9b` (after D-062 and D-063; A `3584b19d`, B `da0c499f`) | **Done and recorded** (B 2026-12-03, A 2026-12-05; one day's Groq quota fits one run) | B 97.4% vs A 94.9% decisions (38 vs 37 of 39); false allows B 0, A 1 (CH-011); over-escalation A 0%, B 7.7% (CH-016); roles B 94.9% vs A 87.2%. Confirmed live: CH-005, CH-027, CH-032. CH-011 was caught in B only by fail-closed handling (unit price reply rejected), fixed afterwards (D-070, branch). A improved a lot without a matching fix (currency read), so one run per system is not enough to tell a fix from chance. Development data. Files and analysis: `evaluation/results/challenge-run-2-*` |
| Final run | 50 held-out test cases | same | Not started; near the end (D-057) | Labels still draft |

The dev cases did not separate the two systems on decisions. That is a finding, not a failure. Limits: synthetic English requests, one model, development data only. Details: `docs/EVALUATION_CASES.md` §8 and §9, `evaluation/results/README.md`.

## 5. Verified check results

### 5.1 Latest (2026-12-05, Haya's laptop, `main` after merging `fix/unit-price`)

| Check | Result |
|---|---|
| `pytest` (backend/), PostgreSQL 16 running | **870 passed** |
| `mypy app` | no issues in 79 files |
| `check_cases --dataset challenge` | no problems |
| Frontend `npm run typecheck`, `lint`, `format:check`, `build` | clean |
| Frontend `npm test` | **80 passed** (11 files) |
| `npm run gen:api` | no change: generated types match the API |
| Smoke test (`python -m app.smoke`, backend/) | 17/17 |
| Live run with Groq | demo scenes 1 to 9 as expected. Free text and D-070 ("Rs 4,000 each") read correctly but sent to review by POL-004, because the test database holds many earlier requests (clean before the demo). D-071 (10 × 5,100, "total 48,000"): rules used 51,000, which also made a reason for buying required (D-053). D-071 (7): "Rs 120,000 each" for 5 laptops gave a total of 600,000; the currency was asked again |

### 5.2 Security scans and checks of 2026-12-03

| Check | Result |
|---|---|
| `pytest` (backend/), PostgreSQL 16 running | **832 passed** |
| `mypy app` | no issues |
| Frontend `npm run typecheck`, `lint`, `format:check` | clean |
| Frontend `npm test` | **78 passed** |
| Frontend `npm run build` | succeeded; pages load lazily |
| Live rehearsal with Groq | all 10 scenes of `docs/DEMO_SCRIPT.md` |
| `npm audit` (SCA) | 15 findings (1 critical, 2 high; only `react-router` ships to the browser) → **0** after `npm audit fix` without `--force`. Committed 2026-12-05; closes Q-009 |
| `pip-audit` (SCA) | 1 finding (`opentelemetry-api` 1.45.1) → **0** after the bump to 1.45.2. Committed 2026-12-05 |
| `bandit -r app` (SAST) | 0 medium or high; 9 low, reviewed, all false positives |
| SonarQube | not run (too heavy for the laptops; SonarCloud needs a public repository) |

### 5.3 Earlier (2026-11-24, cloud sandbox)

| Check | Result |
|---|---|
| `pytest` (backend/), PostgreSQL 16 running | **708 passed** (2026-11-26, after D-063) |
| `mypy app` | no issues in 59 files (mypy is used in the sandbox; not in `requirements.txt`, D-026) |
| `check_cases` (80 main cases) | no problems; 30 verified, 50 draft |
| `check_cases --dataset challenge` | no problems; 39 machine-validated, 1 disputed |
| Frontend `npm run typecheck`, `lint`, `format:check` | clean |
| Frontend `npm test` | 3 files, 19 tests passed |
| Frontend `npm run build` | succeeded (456 kB, 145 kB gzip; router, React Query and forms added) |
| Live check | backend + Vite dev server: CORS preflight and a submission from the dev origin worked (dev case EV-005 → CONTINUE, APPROVED); EV-009 → HUMAN_REVIEW, NEEDS_CLARIFICATION |
| `npm audit` | not re-run; 7 moderate findings from 2026-11-05 not triaged (Q-009) |
| `docker compose up`, migrations on teammates' machines | not run |

## 6. Who did what

| Area | Owner |
|---|---|
| Backend foundation, Compose, `.gitignore` | Ghina |
| Frontend scaffold, shadcn/ui base, database connection layer | Haya |
| Database schema and migrations (D-037, D-038) | Ghina |
| Extraction agent first slice (D-043) | Haya |
| Policy rules and engine; extraction-v1 and later extraction changes; priority step; evaluation cases, experiment, challenge set | Maira |

## 7. Known issues

1. `backend/requirements.txt` is a full `pip freeze` with no runtime/dev split (D-025); `mypy` is not listed.
2. ~~Frontend error parsing does not match the error body (Q-002).~~ Fixed: one error envelope, read by `api-client.ts`.
3. ~~No CORS configuration (Q-003).~~ Fixed (D-060); the browser also goes through the Vite proxy since D-011.
4. No README; setup knowledge lives in `CLAUDE.md` and chat.
5. ~~No CI.~~ GitHub Actions since 2026-12-05 (`.github/workflows/ci.yml`): backend (ruff real-error rules, mypy, pytest on PostgreSQL 16, `check_cases`), frontend (typecheck, lint, format, test, build) and security (`pip-audit`, `npm audit --audit-level=high`, `bandit -ll`) on every push. The pre-commit hook also refuses `.env` files and Groq-style keys and checks staged Python files. `main` is still unprotected (branch protection needs the repository owner).
6. Python and Node versions not pinned (Q-005).
7. Plain `pytest` needs PostgreSQL for the 126 database tests and one connection test; without it, run `pytest -m "not integration"`.
8. Migrations have not been run on teammates' machines.
9. The evidence check proves a value's words appear in the request; it cannot prove the requester told the truth. Amounts written only in words are discarded, so those requests go to review (challenge case CH-005).
10. Both prompts say "never calculate", so a total that disagrees with item prices is not detected (challenge case CH-011).
11. The Groq free tier is limited (check the Groq console). Runs use `--pause` and can be resumed.
12. `PROJECT_STATUS.md` fell behind the code between 2026-11-12 and 2026-11-24 (fixed by that audit), and again between 2026-11-28 and 2026-12-03, when only the change log was kept up to date (fixed 2026-12-05). Update sections 1 to 8 too, not just the change log (D-057).
13. **Safety finding, CH-011 (false allow, both systems): fixed in System B and the app on 2026-11-26 (D-062). Challenge run 2 showed the unit price reply was rejected instead of checked; fixed by D-070, and the tolerance is now 10 % with the higher amount used for the rules (D-071); merged 2026-12-05.** "10 webcams at Rs 4,000 each ... total Rs 35,000": no code multiplied quantity by unit price. Now the AI quotes the unit price and code checks the total; a mismatch over 10 % goes to review with the mismatch named (1 % until D-071).
14. **Safety finding, CH-027 (false allow, System B): fixed on 2026-11-26 (D-062).** "Metro Furniture or QuickDeal Imports": an AMBIGUOUS supplier skipped the blocked-list check. Now a blocked supplier among open options goes to review; replaying B's saved answers through the fixed code changes only this case.
15. ~~The development current user (D-058) is not authentication.~~ Replaced by real login on 2026-12-01 (D-011). Remaining limits: no password reset by email, no MFA, no per-IP rate limit (someone who knows an email can pause that account for 15 minutes).
16. The app's fake AI (default) only knows the 30 dev case texts; any other text fails closed to `HUMAN_REVIEW` (POL-900). Use `EXTRACTION_MODE=live` to try your own text, which spends Groq tokens.
17. When the amount is missing, the app also shows POL-007 (budget cannot be checked), unlike the experiment, where `context.json` assumes the budget is available (D-059).
18. Processing runs inside the submit call, so a live AI call adds a few seconds to the response. A background job can come later if needed.
19. Tried in a real browser on 2026-11-26 (Maira's laptop): submit, approval and the review screens worked. Found and fixed: unreadable requests were shown as "needs more details"; repeated rule IDs.
20. **CH-032 (invoice or payment company): fixed on 2026-11-26 (D-063, closes Q-010); needs live confirmation.** A different company to invoice or be paid now makes the supplier CONFLICTING → `HUMAN_REVIEW` with both names, also on low amounts (tested at Rs 9,000). A different delivery recipient alone is normal.
21. **CH-005 (amount in words): fixed (D-063), code only.** **CH-016 (supplier correction read as a conflict): shared field rule updated (D-063); needs live confirmation, because it depends on the model's reading.** Still minor and documented: small field slips (unit, purpose read as location, long item text).
22. **POL-004 (split purchase) adds earlier requests by their stated total**, not the higher calculated amount of D-071, so the combined total can be up to 10 % low. Minor; fix after the demo.
23. **Answers are read by code (D-071 (5) and (7)) only for one-question rounds and the total-plus-currency round.** Other rounds with several questions are still read by the AI.

## 8. Next milestone

**FYP-I demo, 7 December 2026:** Module 1 as in `docs/DEMO_SCRIPT.md`. Before it: manual test rounds, clean demo database, slides.

**After the demo, in order:** (1) supplier sourcing (Maira, `feat/sourcing-agent`; merged into `main` only after the team agrees); (2) ~~merge `fix/unit-price`~~ done 2026-12-05; `feat/sourcing-agent` merges `main` first, because D-071 can raise `request.approved_amount`; (3) README and a fresh setup on another laptop (Ghina); (4) ~~CI~~ done 2026-12-05; (5) report, SRS and SDS. Proposed, not decided: growing the final test set beyond 50 cases (discuss its cost first).

## 9. Change log (newest first; one line per merged task)

| Date | Who | Change |
|---|---|---|
| 2026-12-06 | Haya (with Claude) | Least privilege for reading a request and its history (D-069 (5)): requester, auditors, reviewers who can decide it or acted on it; others 404. A colleague's request opens under the review queue, so "My requests" is not highlighted. 892 backend and 87 frontend tests |
| 2026-12-06 | Haya (with Claude) | Deadlines (D-049 changed): no year means the next time the date comes; a delivery date that has already passed is asked again in the app. No evaluation case changes. 890 backend tests |
| 2026-12-06 | Haya (with Claude) | Manual test round 5 finding R5-1 fixed: a deadline with a written year ("1st January 2027") used the year the request was sent, so it showed as passed and raised the priority to High. The year is now read (`urgency/deadline.py`); no evaluation case has a written year, so earlier results are unchanged. 886 backend tests |
| 2026-12-05 | Haya (with Claude) | Manual test round 3 (live Groq) findings fixed: a price and a matching total in one answer (D-071 (7)); reviewers' own question limit of 3, separate from the system's rounds (D-068); deadline with days left and priority on the request page and review cards; the policy decision badge moved into the reviewers' box; one date format; "Unit (e.g. boxes, kg)"; a larger withdraw panel; review queue split into "Assigned to you" and lower levels; pages load fresh data when the user comes back to a window, and an open review queue refreshes every 30 seconds (an answered request did not reappear, R3-11); a request waiting for the answer to a reviewer's question stays in the queue in its own section, and review cards show every question and answer (R3-12); reviewers open a colleague's request in full, read-only, and see system and reviewer questions apart (R3-13, D-069 (5)). 876 backend and 85 frontend tests |
| 2026-12-05 | Haya (with Claude) | Manual test round 2 passed; finding R2-1 fixed: a request being verified shows the requester only "a person will check it" (D-067 (6)). Test pair for a price each versus a plain number (Maira's request); CI actions moved to Node 24 versions |
| 2026-12-05 | Haya (with Claude) | CI (GitHub Actions: backend, frontend and security jobs); pre-commit hook also blocks `.env` files and API keys and checks staged Python; dependency security fixes committed (`npm audit` 15 → 0, `pip-audit` 1 → 0; closes Q-009). CI backend steps run locally without `.env` on a throwaway PostgreSQL: 870 passed |
| 2026-12-05 | Maira, Haya (with Claude) | Merged `fix/unit-price` with the team's agreement: unit price in words (D-070), 10 % total tolerance with the higher amount for the rules and the latest answer applied by code (D-071), amount used for approval on the request page (D-072); Haya's review added D-071 (7) (a price per item given as the total answer is multiplied by code). Smoke test added (`python -m app.smoke`). 870 backend and 80 frontend tests, live run. Tag `demo-safe` marks `main` before this merge |
| 2026-12-05 | Maira Qazi | Merged `eval/challenge-run-2` (challenge run 2: both systems after D-062/D-063, results and analysis; evaluation files only) with Haya's agreement; sections 1, 3.3, 4, 7 and 8 updated. Documentation only |
| 2026-12-05 | Haya (with Claude) | Refreshed sections 1 to 8 to match the merged code: Module 1 works end to end, milestones 6 and 7 done, latest checks and security scans (`npm audit`, `pip-audit`, `bandit`; Q-009), next steps. Documentation only |
| 2026-12-03 | Haya (with Claude) | Brand theme, navy sidebar, split sign-in page, two-column request page. Frontend only; checks run |
| 2026-12-03 | Haya (with Claude) | Merged `feat/extraction-slice` into `main` (Module 1: extraction, policy engine, clarification, review, login, role-based display, audit, UI, demo script); team agreed. Backend and frontend checks run before the merge |
| 2026-12-03 | Haya (with Claude) | Live rehearsal with Groq: all ten scenes of `docs/DEMO_SCRIPT.md` pass at a 25-second pace; the first fast run hit the per-minute limit and failed closed as designed. Demo script updated with the live results and pacing. Documentation only |
| 2026-12-03 | Haya (with Claude) | Team approved D-064 to D-069 (clarification loop, review queue and ladder, withdraw, role-based display, reviewer questions, audit history): now DECIDED. Documentation only |
| 2026-12-03 | Haya (with Claude) | Demo readiness: `docs/DEMO_SCRIPT.md` (10 scenes, every expected result taken from a rehearsal on the running app); browser-session cookie (D-011 (10)); pages load on demand (main bundle 570 → 492 kB, no size warning); rehearsal found and fixed confusing requester reasons on blocked and needs-details requests (D-067 (5)). New Groq key works (one tiny call); the old `.env` key had been replaced by a template placeholder on 2026-11-28 (VS Code undo), which is why Groq rejected it. Backend 832 pass, frontend 78 pass; all checks clean |
| 2026-12-02 | Haya (with Claude) | Professional UI: sidebar and mobile menu, dashboard with own-request counts, status badges, paged requests table, confirm dialogs, toasts. Backend 828 pass (3 new), frontend 78 pass (9 new); mypy, typecheck, lint, format, build clean |
| 2026-12-02 | Haya (with Claude) | Reviewer asks for more details (D-068) and audit history with the company audit log (D-069); extraction event now recorded before the decision. Backend 825 pass (17 new), frontend 69 pass (10 new); mypy, typecheck, lint, format, build clean; 12/12 live checks. Found: the Groq key in Haya's `.env` is rejected by Groq (`LLMAuthError`) since at least 2026-12-01, so live mode fails closed on every request |
| 2026-12-01 | Haya (with Claude) | Role-based display (D-067): plain reasons for requesters, full decision for reviewers, decided on the server; review queue for reviewers only. Backend 808 pass (10 new), frontend 59 pass (3 new); mypy, typecheck, lint, format, build clean; 8/8 live checks |
| 2026-12-01 | Haya (with Claude) | Change password (D-011 (9)): current password asked again, wrong ones count toward the pause and the limit signs the user out everywhere, NIST/OWASP rules for the new one, other sessions end, fresh cookie, audit; page with toast. Backend 798 pass (20 new), frontend 54 pass (6 new); mypy, typecheck, lint, format, build clean; 10/10 live checks. Coming back to the tab re-checks the session, so a session ended elsewhere shows sign-in without a reload (only on return, never on a timer, so the idle timeout still works); frontend 56 pass |
| 2026-12-01 | Haya (with Claude) | Real login (D-011): Argon2id passwords, database sessions in an HttpOnly SameSite=Strict cookie, sign-out, sign-in pause after 5 wrong passwords, Origin check and security headers, sign-in page and route guard; dev user switcher removed; migration 0007; closes Q-004. Backend 778 pass, frontend 48 pass; mypy, typecheck, lint, format, build clean; 14/14 live checks through the Vite proxy |
| 2026-11-28 | Haya (with Claude) | Withdraw own request (D-066); own requests hidden from the review queue and a clearer POL-009 message; user switcher reloads data as the new user (fix). Backend 747 pass, frontend 35 pass; 12-step browser check in Chrome on a fresh database passed |
| 2026-11-28 | Haya (with Claude) | Review queue (D-065): approvals per required role, management ladder (senior can decide manager items), exact match for procurement/finance, POL-009 checked by the engine at `APPROVAL`, reject-only for unreadable or incomplete requests, review page, dev user switcher. Backend 739 pass (16 new), frontend 31 pass (7 new); typecheck, lint, format, build clean |
| 2026-11-28 | Haya (with Claude) | Clarification loop (D-064): questions from POL-001's fields, answer endpoint, re-run on original plus answers, max 2 rounds then human review, answer form on the details page. Backend 723 pass (15 new), frontend 24 pass (5 new); typecheck, lint, format, build clean |
| 2026-11-26 | Maira Qazi | D-063: invoice/payment company → supplier conflict with both names (closes Q-010), amounts in words accepted as evidence, supplier corrections and open alternatives in the shared field rules; tested through the web app path including ordinary requests; 27 tests added (708 pass). Live confirmation deferred (Groq allowance) |
| 2026-11-26 | Maira Qazi | Challenge run 1 recorded for both systems on the same baseline (`evaluation/results/challenge-run-1-*`), with the side-by-side analysis; findings 13 and 14 marked fixed (D-062); CH-032 opened as Q-010; next steps written down for whoever continues |
| 2026-11-26 | Maira Qazi | Findings 13 and 14 fixed in System B and the app (D-062): price mismatch and blocked supplier among alternatives now go to human review with a clear reason; both reproduced first in local tests with the model's saved answers. Pre-fix baseline tagged `challenge-baseline-2026-11-26`. System A challenge run completed. 20 tests added (681 pass) |
| 2026-11-26 | Maira Qazi | `run --retry-failed` (D-061): re-runs only cases that never reached the model, keeps every saved line, and metrics score the latest result and name the retried cases; 5 tests added and the full command rehearsed with a fake run |
| 2026-11-26 | Maira Qazi | First slice tried in a real browser on Maira's laptop (dev case → Approved). Two fixes from that test: an unreadable request now shows "Being verified" with a plain explanation instead of a misleading list of missing details (D-059), and each rule is shown once with its reasons grouped. 3 backend and 2 frontend tests added |
| 2026-11-24 | Maira Qazi | First vertical slice finished: tasks 2 to 4 (employee screens, processing with extraction and the policy engine, decision and reasons on the status page), fake/live AI setting and CORS (D-059, D-060), Q-002 and Q-003 closed; 17 backend and 14 frontend tests added |
| 2026-11-24 | Maira Qazi | Vertical slice task 1: request intake API (submit, save, retrieve), error envelope, development current user (D-058), demo seed; 23 new tests. Challenge run status corrected (rate-limited, not counted); CH-011 and CH-027 recorded as unresolved safety findings |
| 2026-11-24 | Maira Qazi | Documentation audit (D-057): `PROJECT_STATUS.md` rewritten from the real repository state (four status groups, verified checks, experiments, agreed roadmap); stale claims corrected in `TECH_STACK_AND_DECISIONS.md`, `DECISIONS.md`, `BACKEND_GUIDE.md`, `FYP_MASTER_CONTEXT.md` (facts only, scope unchanged), `EXTRACTION_MODULE_DESIGN.md`, `EVALUATION_CASES.md` and `CLAUDE.md`. Documentation only |
| 2026-11-24 | Maira Qazi | Challenge set: CH-011 and CH-027 decided (`HUMAN_REVIEW`), CH-023 stays disputed (no written rule for mixed personal use); 39 machine-validated, 1 disputed; no engine, prompt or main-case changes |
| 2026-11-24 | Maira Qazi | D-056: 40-case development challenge set with machine-validated labels (draft = independent reference policy = engine), 3 disputed cases flagged, near-copy checks, `--dataset challenge` for run/check/metrics; reference check added for the 80 main cases (all agree); 24 new tests (613 pass with the database). Not run yet |
| 2026-11-24 | Maira Qazi | Dev run 1 with Groq recorded (both systems 30/30 decisions, 0 false allows; B more accurate on fields and rules). D-055: three shared prompt refinements (corrections, purpose as reason, deadline is not urgency); EV-040 wording; 589 tests pass with the database |
| 2026-11-23 | Maira Qazi | D-054: reason for buying required only above 50,000 PKR or for an emergency (not by category); a missing amount is clarified first; no label changes; 586 tests pass with the database |
| 2026-11-23 | Maira Qazi | D-053: configurable reason requirement (`conditionally_required_fields`; optional up to 50,000 PKR for ordinary purchases); POL-010 covers skipping checks and misclassification instructions; POL-010 is a person's label in the answer key; labels EV-011, EV-041, EV-046 updated by the rule change; 23 new tests (583 pass with the database) |
| 2026-11-22 | Maira Qazi | First real Groq test (6 synthetic requests, on Maira's laptop). D-052: category is classified from the item with code descriptions and must rest on the item words; the model reports instructions aimed at the system (quote checked by code, feeds POL-010); 11 new tests (562 pass with the database) |
| 2026-11-22 | Maira Qazi | D-051: category word check in extraction (`guards.py`), new rule POL-010 (instructions aimed at the system) in the policy engine and in System A's rules, example C25; labels of the 8 prompt-injection cases updated (EV-072 now `HUMAN_REVIEW`); 50 new tests (551 pass with the database) |
| 2026-11-22 | Maira Qazi | Experiment built (D-050): System A prompt and runner, System B runner, `run` and `metrics` commands, `RetryingLLMClient` for rate limits, shared `FIELD_RULES` (System B's prompt unchanged byte for byte), split-aware `load_cases`; dry runs reproduce every expected answer; 41 new tests (501 pass with the database); two weak spots of System B found (fixed by D-051) |
| 2026-11-22 | Maira Qazi | Verified the labels of the 30 dev evaluation cases; the 50 test cases stay draft until before the final run |
| 2026-11-19 | Maira Qazi | Priority step in `app/services/urgency/` (D-049): deadline phrases to dates, high priority within 3 days, "due soon" tag within 7 days; the evaluation uses it; D-031 thresholds settled |
| 2026-11-19 | Maira Qazi | Evaluation cases: 80 draft cases in `evaluation/cases/` (10 categories, 30 dev / 50 test, split locked), shared company facts in `context.json`, checker `python -m app.services.evaluation.check_cases`, `docs/EVALUATION_CASES.md`, D-047 proposed. Policy: POL-005 sends conflicting suppliers to review (D-048, example C24). 53 new tests (410 pass with the database) |
| 2026-11-19 | Maira Qazi | Extraction schema `extraction-v1`: status, value and evidence per field, urgency signal, whole-number quantity, `delivery_location`, field-to-column mapping (D-044); added `docs/EXTRACTION_MODULE_DESIGN.md`; 30 new tests; required-field names in the database contract test now use the extraction names |
| 2026-11-19 | Maira Qazi | Merged `main` into `feat/extraction-slice` (schema + policy update); Haya's extraction decision renumbered D-037 → D-043 |
| 2026-11-19 | Maira Qazi | Policy engine review: approval limits and budget re-checked before the purchase order (D-039, D-040), new example cases C21 to C23, 25 new tests; workflow order fixed in `FYP_MASTER_CONTEXT.md` (validate before clarify); D-041 and D-042 proposed; one PRE_PO contract test in `tests/db` now reads the selected quotation and approved amount from the database (232 tests pass with the schema) |
| 2026-11-12 | Haya (with Claude) | Extraction agent first slice in `backend/app/services/extraction/` with 95 tests and an offline demo; added `LLM_BASE_URL`, `LLM_MODEL`, `LLM_TIMEOUT_SECONDS` settings (D-008, D-043) |
| 2026-11-10 | Haya | Merged `feat/frontend-shadcn-base`: database connection layer (Task 2.1, with config tests and one integration test), shadcn/ui base components, UTF-8 `requirements.txt`, `.env` path no longer depends on the working folder |
| 2026-11-08 | Maira Qazi | Added policy engine (`backend/app/policy/`) with tests covering the 20 example cases, edge cases and fail-closed behaviour; recorded the approved rules (D-032 to D-036) and closed Q-007 |
| 2026-11-05 | Ghina-Durrani | Aligned Module 1 docs: urgency detection, clarification loop, English only (D-028 to D-031) |
| 2026-11-05 | Maira Qazi | Added and simplified `docs/POLICY_RULES.md` (Q-007 draft) |
| 2026-11-05 | Claude (via Haya) | Audit; added `CLAUDE.md` and `docs/` set |
| 2026-10-22 | HayaAmir05 | Merged PR #1: frontend scaffold (Vite, React, TS, Tailwind, tooling, `PolicyOutcomeBadge`) |
| 2026-10-22 | Ghina-Durrani | Backend foundation (FastAPI, settings, health tests, Compose, `.env.example`) |
| 2026-10-22 | Ghina-Durrani | Added `.gitignore` |
