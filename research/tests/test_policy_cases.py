"""Card E2.20's policy-as-code counts (research/scripts/policy_cases.py) on planted answers.

`make test-repro` runs engram policy test and engram policy diff for real;
these tests check the counting alone: a report's cases by outcome and
operation, its failed cases by name, and a diff's row with its widening
paths sorted.
"""

from __future__ import annotations

from scripts import policy_cases


def test_a_report_is_counted_by_outcome_and_operation() -> None:
    counted = policy_cases.suite_counts(
        {
            "policy": "fixture.p v1",
            "total": 3,
            "passed": 2,
            "failed": 1,
            "results": [
                {"name": "a", "op": "write", "passed": True, "mismatches": []},
                {"name": "b", "op": "read", "passed": False, "mismatches": ["rule"]},
                {"name": "c", "op": "read", "passed": True, "mismatches": []},
            ],
        }
    )
    assert counted == {
        "policy": "fixture.p v1",
        "cases": 3,
        "passed": 2,
        "failed": 1,
        "decision_differs": 0,
        "outcome_differs": 0,
        "writes": 1,
        "reads": 2,
        "failed_cases": ["b"],
    }


def test_a_failure_on_the_rule_alone_is_no_decision_difference() -> None:
    """Review E2.20-11: a case failing on its rule id decided alike."""
    counted = policy_cases.suite_counts(
        {
            "policy": "fixture.p v1",
            "total": 3,
            "passed": 0,
            "failed": 3,
            "results": [
                {"name": "a", "op": "write", "passed": False, "mismatches": ["decision", "rule"]},
                {"name": "b", "op": "write", "passed": False, "mismatches": ["status"]},
                {"name": "c", "op": "read", "passed": False, "mismatches": ["rule"]},
            ],
        }
    )
    assert (counted["decision_differs"], counted["outcome_differs"], counted["failed"]) == (1, 2, 3)


def test_a_diff_row_sorts_its_widening_paths() -> None:
    row = policy_cases.pair_row(
        "p within q",
        {
            "candidate": "p v1",
            "ceiling": "q v1",
            "changes": [{}, {}],
            "within": False,
            "widenings": [{"path": "write.team.allowed_sources"}, {"path": "read.honour_grants"}],
        },
    )
    assert row == {
        "pair": "p within q",
        "candidate": "p v1",
        "ceiling": "q v1",
        "changes": 2,
        "within": False,
        "widenings": 2,
        "widening_paths": ["read.honour_grants", "write.team.allowed_sources"],
    }
