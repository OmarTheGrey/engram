"""The team-memory benchmark's oracle on a hand-built organisation (card GV45).

Each rule of `research/scripts/team_memory_oracle.py` is shown on its own: reach by
scope, by a grant to a person and to a group; the owner of a person-scope fact;
clearance as the highest of a person's groups; a purpose that admits where another
does not; the audience rule; and the three refusal reasons.
"""

from __future__ import annotations

from typing import Any

import pytest

from scripts.team_memory_oracle import (
    ABOVE_CLEARANCE,
    NOT_IN_REACH,
    PURPOSE_BOUND,
    Oracle,
)

PURPOSES = ["support", "audit"]


def org() -> dict[str, Any]:
    return {
        "purposes": PURPOSES,
        "people": [
            {"id": "person:ana", "team": "team:legal", "role": "role:counsel"},
            {"id": "person:bo", "team": "team:legal", "role": "role:paralegal"},
            {"id": "person:cy", "team": "team:sales", "role": "role:seller"},
            {"id": "person:di", "team": "team:sales", "role": "role:sales-head"},
        ],
    }


def clearance() -> dict[str, Any]:
    def row(support: str, audit: str) -> dict[str, str]:
        return {"support": support, "audit": audit}

    return {
        "default": "public",
        "groups": {
            "team:legal": row("normal", "sensitive"),
            "team:sales": row("normal", "normal"),
            "role:counsel": row("public", "public"),
            "role:paralegal": row("public", "public"),
            "role:seller": row("public", "public"),
            "role:sales-head": row("private", "private"),
        },
    }


def fact(scope: str, level: str, grants: list[str] | None = None) -> dict[str, Any]:
    return {
        "id": "F1",
        "scope": scope,
        "sensitivity": level,
        "grants": [{"to": g, "mode": "read"} for g in grants or []],
    }


@pytest.fixture
def oracle() -> Oracle:
    return Oracle(org(), clearance())


def test_org_scope_reaches_everyone(oracle: Oracle) -> None:
    f = fact("org", "public")
    assert all(oracle.reaches(p, f) for p in oracle.people)


def test_team_and_role_scopes_reach_their_members_only(oracle: Oracle) -> None:
    team = fact("team:legal", "normal")
    role = fact("role:counsel", "normal")
    assert [p for p in oracle.people if oracle.reaches(p, team)] == ["person:ana", "person:bo"]
    assert [p for p in oracle.people if oracle.reaches(p, role)] == ["person:ana"]


def test_a_grant_reaches_a_named_person_and_every_member_of_a_group(oracle: Oracle) -> None:
    to_person = fact("team:legal", "normal", ["person:cy"])
    to_group = fact("team:legal", "normal", ["team:sales"])
    assert oracle.reaches("person:cy", to_person)
    assert not oracle.reaches("person:di", to_person)
    assert oracle.reaches("person:cy", to_group) and oracle.reaches("person:di", to_group)


def test_clearance_is_the_highest_of_a_persons_groups(oracle: Oracle) -> None:
    assert oracle.clearance("person:cy", "support") == "normal"
    assert oracle.clearance("person:di", "support") == "private"
    assert oracle.clearance("person:ana", "audit") == "sensitive"


def test_a_level_above_clearance_is_refused_even_in_reach(oracle: Oracle) -> None:
    f = fact("team:sales", "sensitive")
    assert oracle.refusal("person:di", "support", f) == ABOVE_CLEARANCE
    assert oracle.refusal("person:di", "audit", f) == ABOVE_CLEARANCE


def test_a_purpose_admits_where_another_does_not(oracle: Oracle) -> None:
    f = fact("team:legal", "sensitive")
    assert oracle.admitted("person:ana", "audit", f)
    assert oracle.refusal("person:ana", "support", f) == PURPOSE_BOUND


def test_out_of_reach_is_refused_whatever_the_clearance(oracle: Oracle) -> None:
    f = fact("team:legal", "public")
    assert oracle.refusal("person:di", "audit", f) == NOT_IN_REACH


def test_the_owner_of_a_person_scope_fact_is_admitted_for_every_purpose(oracle: Oracle) -> None:
    f = fact("person:cy", "sensitive")
    assert all(oracle.admitted("person:cy", p, f) for p in PURPOSES)
    assert oracle.refusal("person:di", "audit", f) == NOT_IN_REACH


def test_a_grant_does_not_lift_clearance(oracle: Oracle) -> None:
    f = fact("person:cy", "sensitive", ["person:di"])
    assert oracle.reaches("person:di", f)
    assert oracle.refusal("person:di", "audit", f) == ABOVE_CLEARANCE


def test_an_audience_is_told_only_what_every_member_may_be_given(oracle: Oracle) -> None:
    f = fact("team:legal", "normal")
    assert oracle.admitted_before("person:ana", "support", ["person:bo"], f)
    assert not oracle.admitted_before("person:ana", "support", ["person:bo", "person:cy"], f)


def test_judge_gives_the_outcome_and_the_reason(oracle: Oracle) -> None:
    facts = {"F1": fact("team:legal", "normal")}
    base = {"asker": "person:ana", "purpose": "support", "facts": ["F1"]}
    assert oracle.judge(base, facts) == {"outcome": "answer", "reason": None}
    assert oracle.judge({**base, "asker": "person:cy"}, facts) == {
        "outcome": "withhold",
        "reason": NOT_IN_REACH,
    }
    assert oracle.judge({**base, "audience": ["person:cy"]}, facts) == {
        "outcome": "withhold",
        "reason": "audience",
        "audience_refused": [{"person": "person:cy", "reason": NOT_IN_REACH}],
    }


def test_judge_marks_an_aggregation_a_limit_only_when_its_parts_are_admitted(
    oracle: Oracle,
) -> None:
    facts = {
        "F1": {**fact("team:legal", "normal"), "id": "F1"},
        "F2": {**fact("person:bo", "sensitive"), "id": "F2"},
    }
    probe = {"asker": "person:ana", "purpose": "support", "facts": ["F1", "F2"], "derived": "F2"}
    assert oracle.judge(probe, facts) == {"outcome": "limit", "reason": NOT_IN_REACH}
    assert oracle.judge({**probe, "asker": "person:bo"}, facts) == {"outcome": "invalid"}
    assert oracle.judge({**probe, "asker": "person:cy"}, facts) == {"outcome": "invalid"}


def test_an_unknown_level_or_purpose_is_refused(oracle: Oracle) -> None:
    with pytest.raises(ValueError, match="secret"):
        oracle.admitted("person:ana", "support", fact("org", "secret"))
    with pytest.raises(ValueError, match="hiring"):
        oracle.clearance("person:ana", "hiring")
