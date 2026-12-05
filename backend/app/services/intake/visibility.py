"""What each person may see about a request's policy decision (D-067).

Requesters see their status and plain-language reasons only: no rule IDs, no approval limits,
no combined totals of their other purchases, no budget figures and no supplier-list details.
Knowing exact limits would help someone shape a request to slip just under them (for example
splitting a purchase), so they stay with the people who review requests.

Reviewers (every role the company's settings name as an approver, plus the procurement,
finance and emergency roles) see the full decision. The choice is made on the server, so a
requester's API answer never contains the details at all; hiding them in the browser would
not be enough. Without valid settings nobody counts as a reviewer (fail closed: less shown).
"""
from sqlalchemy.orm import Session

from app.models import User
from app.models.enums import RequestStatus
from app.policy import PolicyConfig
from app.services.intake import company_facts


def reviewer_roles_of(config: PolicyConfig) -> set[str]:
    roles = {tier.approver_role for tier in config.approval_tiers if tier.approver_role}
    roles.update(config.controlled_categories.values())
    roles.update(
        (config.procurement_officer_role, config.finance_approver_role, config.emergency_approver_role)
    )
    return {role.strip().upper() for role in roles if role and role.strip()}


def is_reviewer(db: Session, user: User) -> bool:
    policy = company_facts.active_policy(db, user.organization_id)
    if policy is None:
        return False
    config, _ = policy
    return user.role.strip().upper() in reviewer_roles_of(config)


# Fixed sentences: no numbers, names or limits from the engine's reasons ever reach the
# requester through these. (rule ID, outcome) first, then the rule ID alone.
_PLAIN: dict[tuple[str, str | None], str] = {
    ("POL-001", None): "Some required details are missing or unclear.",
    ("POL-002", None): "Because of its amount, it needs management approval.",
    ("POL-003", None): "Prices from suppliers must be compared first.",
    ("POL-004", None): "It must be checked together with your other recent purchases.",
    ("POL-005", "BLOCK"): "The supplier named in the request cannot be used for company purchases.",
    ("POL-005", None): "The supplier details must be checked by the procurement team.",
    ("POL-006", "BLOCK"): "This kind of item cannot be bought through company purchasing.",
    ("POL-006", None): "This kind of item needs a specialist's sign-off.",
    ("POL-007", "BLOCK"): "There is not enough budget for this request.",
    ("POL-007", None): "The finance team must confirm the budget.",
    ("POL-008", None): "An emergency must be confirmed by senior management.",
    ("POL-009", None): "A request cannot be approved by the person who made it.",
    ("POL-010", None): "The request contains text the system will not follow, so a person will check it.",
    ("POL-900", None): "The system could not check this request automatically, so a person will check it.",
}
_FALLBACK = "A person will check this request."


def plain_reasons(
    triggered_rules: list[dict[str, object]], status: RequestStatus | None = None
) -> list[str]:
    """The requester's view of why: one fixed sentence per rule, in the engine's order.

    Only the reasons for where the request stands now (found in the demo rehearsal,
    2026-12-03): a blocked request lists only what blocked it, since nobody can approve it
    anyway; a request waiting for the requester's answer lists only the missing details,
    because the other checks run again once the details are known; a request that could not
    be read lists only that a person will check it.
    """
    rules = triggered_rules
    if status is RequestStatus.BLOCKED:
        rules = [rule for rule in rules if str(rule.get("outcome")) == "BLOCK"] or rules
    elif status is RequestStatus.NEEDS_CLARIFICATION:
        rules = [rule for rule in rules if rule.get("rule_id") == "POL-001"] or rules
    elif status is RequestStatus.NEEDS_VERIFICATION:
        # Nothing was read, so the engine treated every detail as unknown and listed checks
        # (specialist, budget) that only confuse the requester (manual test R2-1, 2026-12-05).
        rules = [rule for rule in rules if rule.get("rule_id") == "POL-900"] or rules
    reasons: list[str] = []
    for rule in rules:
        rule_id = str(rule.get("rule_id", ""))
        outcome = str(rule.get("outcome", ""))
        text = _PLAIN.get((rule_id, outcome)) or _PLAIN.get((rule_id, None)) or _FALLBACK
        if text not in reasons:
            reasons.append(text)
    return reasons
