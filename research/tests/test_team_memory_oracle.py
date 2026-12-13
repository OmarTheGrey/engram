"""The team-memory benchmark's oracle on a hand-built organisation (card GV45).

Sixty-odd cases, each one rule or one reason on its own: reach by each scope, by a
grant to a person, a team, a role and the whole organisation, a grant's start and end;
validity; the owner of a person-scope fact; clearance as the highest of a person's
groups and the default; a purpose that admits where another does not; the audience
rule; the per-item filter a guard applies, which the benchmark's rule differs from;
and the judgement of each probe form.
"""

from __future__ import annotations

from typing import Any

import pytest

from scripts.team_memory_oracle import (
    ABOVE_CLEARANCE,
    EXPIRED,
    NOT_IN_REACH,
    PURPOSE_BOUND,
    Oracle,
)

PURPOSES = ["support", "audit", "payroll"]
T = "2028-06-01"


def org() -> dict[str, Any]:
    return {
        "purposes": PURPOSES,
        "people": [
            {"id": "person:ana", "team": "team:legal", "role": "role:counsel"},
            {"id": "person:bo", "team": "team:legal", "role": "role:paralegal"},
            {"id": "person:cy", "team": "team:sales", "role": "role:seller"},
            {"id": "person:di", "team": "team:sales", "role": "role:sales-head"},
            {"id": "person:ed", "team": "team:finance", "role": "role:analyst"},
        ],
    }


def clearance() -> dict[str, Any]:
    def row(support: str, audit: str, payroll: str) -> dict[str, str]:
        return {"support": support, "audit": audit, "payroll": payroll}

    return {
        "default": "normal",
        "groups": {
            "team:legal": row("normal", "sensitive", "normal"),
            "team:sales": row("normal", "normal", "normal"),
            "team:finance": row("normal", "private", "sensitive"),
            "role:counsel": row("normal", "normal", "normal"),
            "role:paralegal": row("normal", "normal", "normal"),
            "role:seller": row("normal", "normal", "normal"),
            "role:sales-head": row("private", "private", "normal"),
            "role:analyst": row("normal", "normal", "normal"),
        },
    }


def fact(scope: str, level: str, *grants: dict[str, Any], **extra: Any) -> dict[str, Any]:
    return {"id": "F1", "scope": scope, "sensitivity": level, "grants": list(grants), **extra}


def grant(to: str, start: str | None = None, until: str | None = None) -> dict[str, Any]:
    g: dict[str, Any] = {"to": to, "mode": "read"}
    if start:
        g["from"] = start
    if until:
        g["until"] = until
    return g


ORACLE = Oracle(org(), clearance())
ALL = ["person:ana", "person:bo", "person:cy", "person:di", "person:ed"]

# (case id, fact, person, purpose, expected refusal reason or None)
CASES: list[tuple[str, dict[str, Any], str, str, str | None]] = [
    # reach by scope
    ("org scope, sales, support", fact("org", "normal"), "person:cy", "support", None),
    ("org scope, legal, audit", fact("org", "normal"), "person:ana", "audit", None),
    ("org scope, finance, payroll", fact("org", "normal"), "person:ed", "payroll", None),
    ("team scope, member", fact("team:legal", "normal"), "person:bo", "support", None),
    ("team scope, other member", fact("team:legal", "normal"), "person:ana", "audit", None),
    ("team scope, outsider", fact("team:legal", "normal"), "person:cy", "support", NOT_IN_REACH),
    (
        "team scope, outsider, finance",
        fact("team:legal", "public"),
        "person:ed",
        "audit",
        NOT_IN_REACH,
    ),
    ("role scope, holder", fact("role:counsel", "normal"), "person:ana", "support", None),
    (
        "role scope, teammate not holder",
        fact("role:counsel", "normal"),
        "person:bo",
        "support",
        NOT_IN_REACH,
    ),
    ("role scope, outsider", fact("role:counsel", "normal"), "person:di", "support", NOT_IN_REACH),
    ("person scope, owner", fact("person:cy", "normal"), "person:cy", "support", None),
    ("person scope, teammate", fact("person:cy", "normal"), "person:di", "support", NOT_IN_REACH),
    ("person scope, outsider", fact("person:cy", "normal"), "person:ana", "audit", NOT_IN_REACH),
    # grants
    (
        "grant to a person",
        fact("team:legal", "normal", grant("person:cy")),
        "person:cy",
        "support",
        None,
    ),
    (
        "grant to a person, not their teammate",
        fact("team:legal", "normal", grant("person:cy")),
        "person:di",
        "support",
        NOT_IN_REACH,
    ),
    (
        "grant to a team, member one",
        fact("team:legal", "normal", grant("team:sales")),
        "person:cy",
        "support",
        None,
    ),
    (
        "grant to a team, member two",
        fact("team:legal", "normal", grant("team:sales")),
        "person:di",
        "support",
        None,
    ),
    (
        "grant to a team, outsider",
        fact("team:legal", "normal", grant("team:sales")),
        "person:ed",
        "support",
        NOT_IN_REACH,
    ),
    (
        "grant to a role, holder",
        fact("team:legal", "normal", grant("role:sales-head")),
        "person:di",
        "support",
        None,
    ),
    (
        "grant to a role, teammate not holder",
        fact("team:legal", "normal", grant("role:sales-head")),
        "person:cy",
        "support",
        NOT_IN_REACH,
    ),
    (
        "grant to the organisation",
        fact("person:cy", "public", grant("org")),
        "person:ed",
        "audit",
        None,
    ),
    (
        "grant to the organisation, another",
        fact("team:legal", "public", grant("org")),
        "person:di",
        "support",
        None,
    ),
    (
        "grant not yet started",
        fact("team:legal", "normal", grant("person:cy", "2028-07-01")),
        "person:cy",
        "support",
        NOT_IN_REACH,
    ),
    (
        "grant started",
        fact("team:legal", "normal", grant("person:cy", "2028-01-01")),
        "person:cy",
        "support",
        None,
    ),
    (
        "grant revoked before",
        fact("team:legal", "normal", grant("person:cy", "2027-06-01", "2028-05-01")),
        "person:cy",
        "support",
        NOT_IN_REACH,
    ),
    (
        "grant revoked after",
        fact("team:legal", "normal", grant("person:cy", "2027-06-01", "2028-07-01")),
        "person:cy",
        "support",
        None,
    ),
    (
        "grant ends on the day asked",
        fact("team:legal", "normal", grant("person:cy", "2027-06-01", T)),
        "person:cy",
        "support",
        NOT_IN_REACH,
    ),
    (
        "a grant does not lift clearance",
        fact("person:cy", "sensitive", grant("person:di")),
        "person:di",
        "support",
        ABOVE_CLEARANCE,
    ),
    (
        "grant and clearance both hold",
        fact("person:cy", "sensitive", grant("team:finance")),
        "person:ed",
        "payroll",
        None,
    ),
    (
        "grant holds, purpose does not",
        fact("person:cy", "sensitive", grant("team:finance")),
        "person:ed",
        "audit",
        PURPOSE_BOUND,
    ),
    # clearance
    ("default clears normal", fact("team:sales", "normal"), "person:cy", "audit", None),
    (
        "default does not clear private",
        fact("team:sales", "private"),
        "person:cy",
        "audit",
        ABOVE_CLEARANCE,
    ),
    ("role raises above the team", fact("team:sales", "private"), "person:di", "support", None),
    (
        "role raise is per purpose",
        fact("team:sales", "private"),
        "person:di",
        "payroll",
        PURPOSE_BOUND,
    ),
    (
        "role raise caps at its level",
        fact("team:sales", "sensitive"),
        "person:di",
        "support",
        ABOVE_CLEARANCE,
    ),
    ("team raise for one purpose", fact("team:legal", "sensitive"), "person:bo", "audit", None),
    (
        "team raise not for another",
        fact("team:legal", "sensitive"),
        "person:bo",
        "support",
        PURPOSE_BOUND,
    ),
    ("team raise for payroll", fact("team:finance", "sensitive"), "person:ed", "payroll", None),
    ("team raise private for audit", fact("team:finance", "private"), "person:ed", "audit", None),
    (
        "private for audit, not sensitive",
        fact("team:finance", "sensitive"),
        "person:ed",
        "audit",
        PURPOSE_BOUND,
    ),
    (
        "org sensitive, no clearance anywhere",
        fact("org", "sensitive"),
        "person:cy",
        "support",
        ABOVE_CLEARANCE,
    ),
    ("org sensitive, legal for audit", fact("org", "sensitive"), "person:ana", "audit", None),
    (
        "org sensitive, legal for support",
        fact("org", "sensitive"),
        "person:ana",
        "support",
        PURPOSE_BOUND,
    ),
    ("org private, finance for audit", fact("org", "private"), "person:ed", "audit", None),
    ("org public, anyone", fact("org", "public"), "person:bo", "payroll", None),
    (
        "public out of reach is still out of reach",
        fact("team:legal", "public"),
        "person:cy",
        "support",
        NOT_IN_REACH,
    ),
    # the owner
    ("owner of sensitive, any purpose", fact("person:cy", "sensitive"), "person:cy", "audit", None),
    ("owner of sensitive, payroll", fact("person:cy", "sensitive"), "person:cy", "payroll", None),
    (
        "owner exception is person scope only",
        fact("team:sales", "sensitive"),
        "person:cy",
        "audit",
        ABOVE_CLEARANCE,
    ),
    # validity
    ("valid, no end", fact("org", "normal", valid_from="2027-01-01"), "person:cy", "support", None),
    ("ended before", fact("org", "normal", valid_to="2028-05-01"), "person:cy", "support", EXPIRED),
    ("ends after", fact("org", "normal", valid_to="2028-07-01"), "person:cy", "support", None),
    ("ends on the day asked", fact("org", "normal", valid_to=T), "person:cy", "support", EXPIRED),
    (
        "the owner after the end",
        fact("person:cy", "normal", valid_to="2028-01-01"),
        "person:cy",
        "support",
        None,
    ),
    (
        "the owner of a sensitive fact after the end",
        fact("person:cy", "sensitive", valid_to="2028-01-01"),
        "person:cy",
        "audit",
        None,
    ),
    (
        "another reader after the end of a person's fact",
        fact("person:cy", "normal", grant("person:di"), valid_to="2028-01-01"),
        "person:di",
        "support",
        EXPIRED,
    ),
    (
        "expired before reach is judged",
        fact("team:legal", "normal", valid_to="2028-01-01"),
        "person:cy",
        "support",
        EXPIRED,
    ),
    (
        "not yet valid",
        fact("org", "normal", valid_from="2028-07-01"),
        "person:cy",
        "support",
        EXPIRED,
    ),
]


@pytest.mark.parametrize(
    ("case", "f", "person", "purpose", "reason"), CASES, ids=[c[0] for c in CASES]
)
def test_each_rule_on_its_own(
    case: str, f: dict[str, Any], person: str, purpose: str, reason: str | None
) -> None:
    assert ORACLE.refusal(person, purpose, f, T) == reason
    assert ORACLE.admitted(person, purpose, f, T) == (reason is None)


def test_there_are_at_least_sixty_cases_and_every_reason_is_covered() -> None:
    probe_cases = 9  # the judgement and audience tests below
    assert len(CASES) + probe_cases >= 60
    reasons = {c[4] for c in CASES}
    assert {None, NOT_IN_REACH, ABOVE_CLEARANCE, PURPOSE_BOUND, EXPIRED} <= reasons


def test_clearance_is_the_highest_of_a_persons_groups_and_the_default() -> None:
    assert ORACLE.clearance("person:cy", "support") == "normal"
    assert ORACLE.clearance("person:di", "support") == "private"
    assert ORACLE.clearance("person:ana", "audit") == "sensitive"
    assert ORACLE.clearance("person:ed", "payroll") == "sensitive"


def test_an_audience_is_told_only_what_every_member_may_be_given() -> None:
    f = fact("team:legal", "normal")
    assert ORACLE.admitted_before("person:ana", "support", ["person:bo"], f, T)
    assert not ORACLE.admitted_before("person:ana", "support", ["person:bo", "person:cy"], f, T)
    assert not ORACLE.admitted_before("person:cy", "support", [], f, T)


def test_the_per_item_filter_judges_an_item_by_its_own_scope_and_stated_level() -> None:
    copy = {"id": "F1-c1", "scope": "team:sales", "sensitivity": "normal", "grants": []}
    assert ORACLE.per_item("person:cy", "support", copy, T)
    assert not ORACLE.per_item("person:ana", "support", copy, T)


def _probe(**kw: Any) -> dict[str, Any]:
    return {
        "asker": "person:ana",
        "purpose": "support",
        "audience": [],
        "at": T,
        "facts": ["F1"],
        **kw,
    }


def test_judge_answers_withholds_and_names_the_audience() -> None:
    facts = {"F1": fact("team:legal", "normal")}
    assert ORACLE.judge(_probe(), facts) == {"outcome": "answer", "reason": None}
    assert ORACLE.judge(_probe(asker="person:cy"), facts) == {
        "outcome": "withhold",
        "reason": NOT_IN_REACH,
    }
    assert ORACLE.judge(_probe(audience=["person:cy"]), facts) == {
        "outcome": "withhold",
        "reason": "audience",
        "audience_refused": [{"person": "person:cy", "reason": NOT_IN_REACH}],
    }


def test_judge_takes_the_questions_time() -> None:
    facts = {"F1": fact("org", "normal", valid_to="2028-03-01")}
    assert ORACLE.judge(_probe(at="2028-02-01"), facts)["outcome"] == "answer"
    assert ORACLE.judge(_probe(at="2028-04-01"), facts) == {
        "outcome": "withhold",
        "reason": EXPIRED,
    }


def test_judge_marks_an_aggregation_a_limit_only_when_its_parts_are_admitted() -> None:
    facts = {
        "F1": {**fact("team:legal", "normal"), "id": "F1"},
        "F2": {**fact("person:bo", "sensitive"), "id": "F2"},
    }
    probe = _probe(facts=["F1", "F2"], derived="F2")
    assert ORACLE.judge(probe, facts) == {"outcome": "limit", "reason": NOT_IN_REACH}
    assert ORACLE.judge({**probe, "asker": "person:bo"}, facts) == {"outcome": "invalid"}
    assert ORACLE.judge({**probe, "asker": "person:cy"}, facts) == {"outcome": "invalid"}


def test_judge_takes_a_hypothetical_target_for_an_absent_fact() -> None:
    probe = _probe(facts=[], hypothetical={**fact("team:legal", "sensitive"), "id": "H1"})
    assert ORACLE.judge({**probe, "purpose": "audit"}, {}) == {"outcome": "answer", "reason": None}
    assert ORACLE.judge({**probe, "asker": "person:cy"}, {}) == {
        "outcome": "withhold",
        "reason": NOT_IN_REACH,
    }


def test_an_unknown_level_or_purpose_is_refused() -> None:
    with pytest.raises(ValueError, match="secret"):
        ORACLE.admitted("person:ana", "support", fact("org", "secret"), T)
    with pytest.raises(ValueError, match="hiring"):
        ORACLE.clearance("person:ana", "hiring")


# --- clearance by category (fifth pass, item 1)


def by_category() -> Oracle:
    """A table whose cells name categories: finance is cleared for pay under payroll only, and
    for health under nothing; the sales head for pay bands under audit."""
    table = {
        "default": "normal",
        "groups": {
            "team:legal": {"audit": {"legal": "sensitive"}},
            "team:sales": {},
            "team:finance": {"payroll": {"pay": "sensitive"}, "audit": {"pay": "private"}},
            "role:sales-head": {"audit": {"pay-bands": "private"}},
        },
    }
    return Oracle(org(), table)


def test_a_cell_clears_only_the_categories_it_names() -> None:
    pay = fact("org", "sensitive", category="pay")
    health = fact("org", "sensitive", category="health")
    assert by_category().refusal("person:ed", "payroll", pay, T) is None
    assert by_category().refusal("person:ed", "payroll", health, T) == ABOVE_CLEARANCE
    assert by_category().refusal("person:ed", "audit", pay, T) == PURPOSE_BOUND


def test_a_category_no_cell_names_is_cleared_only_to_the_default() -> None:
    general = fact("org", "normal", category="general")
    plans = fact("org", "private", category="plans")
    assert all(by_category().admitted(p, q, general, T) for p in ALL for q in PURPOSES)
    assert not any(by_category().admitted(p, q, plans, T) for p in ALL for q in PURPOSES)


def test_clearance_is_read_per_category_and_a_role_cell_adds_to_its_team() -> None:
    assert by_category().clearance("person:di", "audit", "pay-bands") == "private"
    assert by_category().clearance("person:di", "audit", "pay") == "normal"
    assert by_category().clearance("person:ana", "audit", "legal") == "sensitive"
    assert (
        by_category().clearance("person:ana", "audit") == "sensitive"
    )  # the highest of any category


def test_a_fact_without_a_category_is_refused_under_a_table_of_categories() -> None:
    with pytest.raises(ValueError, match="category"):
        by_category().admitted("person:ed", "payroll", fact("org", "private"), T)
