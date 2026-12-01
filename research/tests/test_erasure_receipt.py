"""Card E9.14's proof of concept (research/scripts/erasure_receipt.py) on planted records.

`make test-repro` runs the core suite for real; these tests check the
counting alone: a case matches when its verdict, failed check and unchecked
checks are the expected ones, a tampering counts as detected only when
invalid, an unprovable case counts only when unchecked, and a named case the
record lacks is an error.
"""

from __future__ import annotations

from typing import Any

import pytest

from scripts import erasure_receipt


def case(
    name: str,
    verdict: str,
    failed: str | None,
    unchecked: list[str],
    expected: tuple[str, str | None, list[str]],
) -> dict[str, Any]:
    return {
        "case": name,
        "expected": {"verdict": expected[0], "failed": expected[1], "unchecked": expected[2]},
        "verdict": verdict,
        "failed_at": failed,
        "unchecked": unchecked,
        "checks_ok": 3,
    }


def record(cases: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "envelope_sha256": "ab" * 32,
        "envelope_bytes": 10,
        "receipt": {"results": {"items_erased": 3}},
        "cases": cases,
    }


def test_matched_detected_and_unchecked_are_counted() -> None:
    counted = erasure_receipt.count(
        record(
            [
                case("as issued", "valid", None, [], ("valid", None, [])),
                case("edited", "invalid", "signature", [], ("invalid", "signature", [])),
                case("forged", "invalid", "record", [], ("invalid", "head", [])),
                case(
                    "no key", "unchecked", None, ["signature"], ("unchecked", None, ["signature"])
                ),
            ]
        ),
        ["edited", "forged"],
        ["no key"],
    )
    assert counted["totals"] == {
        "cases": 4,
        "matched": 3,
        "tampering": 2,
        "tampering_detected": 2,
        "unprovable": 1,
        "unprovable_unchecked": 1,
        "valid": 1,
    }
    assert counted["envelope"] == {"sha256": "ab" * 32, "bytes": 10}


def test_a_tampering_that_verifies_is_not_detected_and_an_unprovable_valid_is_not_counted() -> None:
    counted = erasure_receipt.count(
        record(
            [
                case("edited", "valid", None, [], ("invalid", "signature", [])),
                case("no store", "valid", None, [], ("unchecked", None, ["store:fake"])),
            ]
        ),
        ["edited"],
        ["no store"],
    )
    assert counted["totals"]["tampering_detected"] == 0
    assert counted["totals"]["unprovable_unchecked"] == 0
    assert counted["totals"]["matched"] == 0


def test_a_case_the_record_lacks_is_an_error() -> None:
    with pytest.raises(RuntimeError, match="no case named"):
        erasure_receipt.count(record([]), ["edited"], [])
