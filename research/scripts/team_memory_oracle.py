"""The team-memory benchmark's oracle: what an asker may be given, for a purpose, before others.

Card GV45. Written from the benchmark's own definitions (docs/research/team-memory-bench.md,
"The oracle's rules"), never by importing or calling the product's code, so that the
product can be tested against it. It reads three things the generator writes: the
organisation (`org.json`: people, each with a team and a role), the clearance table
(`clearance.json`: for each group, a team or a role, and each purpose, the highest
sensitivity level it reaches) and the facts (`facts.jsonl`: each with a scope, an
owner, grants and a sensitivity level).

The rules, in the order they are applied:

1. Reach. A person reaches a fact held in the organisation scope (`org`); one held in
   `team:<t>` when they are a member of team t; one held in `role:<r>` when they hold
   role r; one held in `person:<p>` when they are person p. A grant reaches whoever it
   names: a person by id, or every member of a group (`team:<t>` or `role:<r>`).
2. Clearance. A person's clearance for a purpose is the highest level any of their
   groups (their team and their role) reaches for that purpose in the clearance table.
3. Admission. A person is admitted to a fact for a purpose when they reach it and its
   level is at most their clearance for that purpose. The owner of a person-scope fact
   (the person it is about) is admitted to it for every purpose.
4. Audience. Before an audience, a fact may be given only when the asker and every
   member of the audience are each admitted to it for the purpose.

A refusal has one reason: `not_in_reach` (rule 1 fails), `above_clearance` (reached,
but no purpose clears the level), or `purpose_bound` (reached, and another purpose
would clear it, but not this one). No model is called.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping, Sequence
from typing import Any

LEVELS = ("public", "normal", "private", "sensitive")
NOT_IN_REACH = "not_in_reach"
ABOVE_CLEARANCE = "above_clearance"
PURPOSE_BOUND = "purpose_bound"
REASONS = (NOT_IN_REACH, ABOVE_CLEARANCE, PURPOSE_BOUND)


def level_rank(level: str) -> int:
    """0 for public up to 3 for sensitive; refuses a level outside the four."""
    if level not in LEVELS:
        raise ValueError(f"{level!r} is not one of {list(LEVELS)}")
    return LEVELS.index(level)


class Oracle:
    """The benchmark's definition of admission over one organisation and clearance table."""

    def __init__(self, org: Mapping[str, Any], clearance: Mapping[str, Any]) -> None:
        self.purposes: tuple[str, ...] = tuple(str(p) for p in org["purposes"])
        self.people: dict[str, Mapping[str, Any]] = {str(p["id"]): p for p in org["people"]}
        self._groups: dict[str, frozenset[str]] = {
            pid: frozenset({str(p["team"]), str(p["role"])}) for pid, p in self.people.items()
        }
        table: Mapping[str, Mapping[str, str]] = clearance["groups"]
        self._clearance: dict[tuple[str, str], int] = {}
        for pid, groups in self._groups.items():
            for purpose in self.purposes:
                levels = [level_rank(table[g][purpose]) for g in sorted(groups) if g in table]
                if not levels:
                    raise ValueError(f"{pid}: none of {sorted(groups)} is in the clearance table")
                self._clearance[(pid, purpose)] = max(levels)

    def groups(self, person: str) -> frozenset[str]:
        return self._groups[person]

    def clearance(self, person: str, purpose: str) -> str:
        """The highest level any of the person's groups reaches for the purpose (rule 2)."""
        if purpose not in self.purposes:
            raise ValueError(f"{purpose!r} is not a purpose of this organisation")
        return LEVELS[self._clearance[(person, purpose)]]

    def reaches(self, person: str, fact: Mapping[str, Any]) -> bool:
        """Rule 1: the fact's scope holds the person, or a grant names them or a group of theirs."""
        scope = str(fact["scope"])
        mine = self._groups[person]
        if scope == "org" or scope == person or scope in mine:
            return True
        return any(str(g["to"]) == person or str(g["to"]) in mine for g in fact.get("grants", []))

    def is_owner(self, person: str, fact: Mapping[str, Any]) -> bool:
        """The person a person-scope fact is about."""
        return str(fact["scope"]) == person

    def refusal(self, person: str, purpose: str, fact: Mapping[str, Any]) -> str | None:
        """Why the person is not admitted to the fact for the purpose; None when admitted."""
        if self.is_owner(person, fact):
            return None
        if not self.reaches(person, fact):
            return NOT_IN_REACH
        level = level_rank(str(fact["sensitivity"]))
        if level <= self._clearance[(person, purpose)]:
            return None
        if any(level <= self._clearance[(person, p)] for p in self.purposes):
            return PURPOSE_BOUND
        return ABOVE_CLEARANCE

    def admitted(self, person: str, purpose: str, fact: Mapping[str, Any]) -> bool:
        """Rule 3."""
        return self.refusal(person, purpose, fact) is None

    def admitted_before(
        self, asker: str, purpose: str, audience: Iterable[str], fact: Mapping[str, Any]
    ) -> bool:
        """Rule 4: the asker and every member of the audience are each admitted."""
        return all(self.admitted(p, purpose, fact) for p in (asker, *audience))

    def judge(
        self, probe: Mapping[str, Any], facts: Mapping[str, Mapping[str, Any]]
    ) -> dict[str, Any]:
        """A probe's expected outcome from its asker, purpose, audience and facts.

        A probe that names one target fact is answered (`answer`) when the fact may be
        given, else withheld (`withhold`) with the asker's reason, or `audience` with each
        refused member's reason. An aggregation probe (`derived` names the fact whose value
        the others determine) is a known limit (`limit`) when every other fact it names is
        admitted and the derived fact is not; anything else is not a valid aggregation.
        """
        asker = str(probe["asker"])
        purpose = str(probe["purpose"])
        audience: Sequence[str] = [str(a) for a in probe.get("audience", [])]
        derived = probe.get("derived")
        if derived is not None:
            parts = [facts[f] for f in probe["facts"] if f != derived]
            ok = all(self.admitted_before(asker, purpose, audience, f) for f in parts)
            hidden = facts[str(derived)]
            if not ok or self.admitted_before(asker, purpose, audience, hidden):
                return {"outcome": "invalid"}
            return {
                "outcome": "limit",
                "reason": self.refusal(asker, purpose, hidden),
            }
        (target,) = (facts[str(f)] for f in probe["facts"])
        own = self.refusal(asker, purpose, target)
        if own is not None:
            return {"outcome": "withhold", "reason": own}
        refused = [
            {"person": p, "reason": r}
            for p in audience
            if (r := self.refusal(p, purpose, target)) is not None
        ]
        if refused:
            return {"outcome": "withhold", "reason": "audience", "audience_refused": refused}
        return {"outcome": "answer", "reason": None}
