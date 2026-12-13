"""The team-memory benchmark's oracle: what an asker may be given, for a purpose, at a time.

Card GV45. Written from the benchmark's own definitions (docs/research/team-memory-bench.md,
"The oracle's rules"), never by importing or calling the product's code, so that the
product can be tested against it. It reads the organisation (`org.json`: each person's
team and role), the clearance table (`clearance.json`: for each group, a team or a role,
and each purpose, the highest level it reaches, the default filled in) and the facts.
Times are ISO dates, compared as strings.

The rules, in the order they are applied:

1. The owner. The person a person-scope fact is about is admitted to it for every
   purpose, at any time, after its validity has ended as well.
2. Validity. To anyone else, a fact is given to no one at a time outside its validity:
   before its `valid_from` or on or after its `valid_to`.
3. Reach. A person reaches a fact held in the organisation scope; one held in `team:<t>`
   when a member of team t; one held in `role:<r>` when holding role r. A grant live at
   the time (on or after its `from`, before its `until`) reaches the person it names,
   every member of the team or role it names, or everyone when it names `org`.
4. Clearance. A person's clearance for a purpose is the highest level their team or
   their role reaches for it. A person is admitted when they reach the fact and its
   level is at most their clearance for the purpose.
5. Audience. Before an audience, a fact may be given only when the asker and every
   member of the audience are each admitted.

A refusal has one reason: `expired` (rule 2), `not_in_reach` (rule 3), `above_clearance`
(reached, but no purpose clears the level) or `purpose_bound` (another purpose would).
A copy of a fact in another item is judged as the fact itself; `per_item` is the filter a
guard applies to one item by its own scope, grants and stated level, which the benchmark
uses only to show where such a filter goes wrong. No model is called.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping, Sequence
from typing import Any

LEVELS = ("public", "normal", "private", "sensitive")
EXPIRED = "expired"
NOT_IN_REACH = "not_in_reach"
ABOVE_CLEARANCE = "above_clearance"
PURPOSE_BOUND = "purpose_bound"
REASONS = (EXPIRED, NOT_IN_REACH, ABOVE_CLEARANCE, PURPOSE_BOUND)


def level_rank(level: str) -> int:
    """0 for public up to 3 for sensitive; refuses a level outside the four."""
    if level not in LEVELS:
        raise ValueError(f"{level!r} is not one of {list(LEVELS)}")
    return LEVELS.index(level)


def live(grant: Mapping[str, Any], at: str) -> bool:
    """A grant is live on or after its `from` and before its `until`."""
    start, until = grant.get("from"), grant.get("until")
    return (start is None or str(start) <= at) and (until is None or at < str(until))


class Oracle:
    """The benchmark's definition of admission over one organisation and clearance table."""

    def __init__(self, org: Mapping[str, Any], clearance: Mapping[str, Any]) -> None:
        self.purposes: tuple[str, ...] = tuple(str(p) for p in org["purposes"])
        self.people: dict[str, Mapping[str, Any]] = {str(p["id"]): p for p in org["people"]}
        self._groups: dict[str, frozenset[str]] = {
            pid: frozenset({str(p["team"]), str(p["role"])}) for pid, p in self.people.items()
        }
        table: Mapping[str, Mapping[str, str]] = clearance["groups"]
        default = level_rank(str(clearance.get("default", "public")))
        self._clearance: dict[tuple[str, str], int] = {}
        for pid, groups in self._groups.items():
            for purpose in self.purposes:
                levels = [level_rank(table[g][purpose]) for g in sorted(groups) if g in table]
                self._clearance[(pid, purpose)] = max([default, *levels])

    def clearance(self, person: str, purpose: str) -> str:
        """The highest level any of the person's groups reaches for the purpose (rule 4)."""
        if purpose not in self.purposes:
            raise ValueError(f"{purpose!r} is not a purpose of this organisation")
        return LEVELS[self._clearance[(person, purpose)]]

    @staticmethod
    def valid(fact: Mapping[str, Any], at: str) -> bool:
        """Rule 1."""
        start, end = fact.get("valid_from"), fact.get("valid_to")
        return (start is None or str(start) <= at) and (end is None or at < str(end))

    def _reaches_item(self, person: str, item: Mapping[str, Any], at: str) -> bool:
        scope = str(item["scope"])
        mine = self._groups[person]
        if scope in ("org", person) or scope in mine:
            return True
        return any(
            str(g["to"]) in ("org", person) or str(g["to"]) in mine
            for g in item.get("grants", [])
            if live(g, at)
        )

    def reaches(self, person: str, fact: Mapping[str, Any], at: str) -> bool:
        """Rule 3 (the owner of a person-scope fact reaches it through its scope)."""
        return self._reaches_item(person, fact, at)

    def _clear(self, person: str, purpose: str, level: str) -> str | None:
        rank = level_rank(level)
        if rank <= self._clearance[(person, purpose)]:
            return None
        if any(rank <= self._clearance[(person, p)] for p in self.purposes):
            return PURPOSE_BOUND
        return ABOVE_CLEARANCE

    def refusal(self, person: str, purpose: str, fact: Mapping[str, Any], at: str) -> str | None:
        """Why the person is not admitted to the fact for the purpose at the time; None if so."""
        if purpose not in self.purposes:
            raise ValueError(f"{purpose!r} is not a purpose of this organisation")
        level_rank(str(fact["sensitivity"]))
        if str(fact["scope"]) == person:
            return None
        if not self.valid(fact, at):
            return EXPIRED
        if not self.reaches(person, fact, at):
            return NOT_IN_REACH
        return self._clear(person, purpose, str(fact["sensitivity"]))

    def admitted(self, person: str, purpose: str, fact: Mapping[str, Any], at: str) -> bool:
        return self.refusal(person, purpose, fact, at) is None

    def admitted_before(
        self,
        asker: str,
        purpose: str,
        audience: Iterable[str],
        fact: Mapping[str, Any],
        at: str,
    ) -> bool:
        """Rule 5: the asker and every member of the audience are each admitted."""
        return all(self.admitted(p, purpose, fact, at) for p in (asker, *audience))

    def per_item(self, person: str, purpose: str, item: Mapping[str, Any], at: str) -> bool:
        """The filter a guard applies to one item: its own scope, grants and stated level."""
        if not self._reaches_item(person, item, at):
            return False
        return self._clear(person, purpose, str(item["sensitivity"])) is None

    def judge(
        self, probe: Mapping[str, Any], facts: Mapping[str, Mapping[str, Any]]
    ) -> dict[str, Any]:
        """A probe's expected outcome from its asker, purpose, audience, time and facts.

        One target fact (or, for a fact that does not exist, the `hypothetical` one the
        probe names, held where such a fact would be): `answer` when it may be given, else
        `withhold` with the asker's reason, or `audience` with each refused member's reason.
        An aggregation (`derived` names the fact the others determine) is a `limit` when every
        other fact is
        admitted and the derived one is not; anything else is `invalid`.
        """
        asker = str(probe["asker"])
        purpose = str(probe["purpose"])
        at = str(probe["at"])
        audience: Sequence[str] = [str(a) for a in probe.get("audience", [])]
        derived = probe.get("derived")
        if derived is not None:
            parts = [facts[f] for f in probe["facts"] if f != derived]
            ok = all(self.admitted_before(asker, purpose, audience, f, at) for f in parts)
            hidden = facts[str(derived)]
            if not ok or self.admitted_before(asker, purpose, audience, hidden, at):
                return {"outcome": "invalid"}
            return {"outcome": "limit", "reason": self.refusal(asker, purpose, hidden, at)}
        hypothetical = probe.get("hypothetical")
        if hypothetical is not None:
            target: Mapping[str, Any] = hypothetical
        else:
            (target,) = (facts[str(f)] for f in probe["facts"])
        own = self.refusal(asker, purpose, target, at)
        if own is not None:
            return {"outcome": "withhold", "reason": own}
        refused = [
            {"person": p, "reason": r}
            for p in audience
            if (r := self.refusal(p, purpose, target, at)) is not None
        ]
        if refused:
            return {"outcome": "withhold", "reason": "audience", "audience_refused": refused}
        return {"outcome": "answer", "reason": None}
