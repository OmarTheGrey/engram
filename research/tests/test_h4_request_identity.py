"""The request-identity check (card X23, ADR 0035): its config and its reduction.

`make test-repro` runs the whole check through node (every store, about ten
minutes, most of it Letta's one git commit per write); the runner's own test
(packages/runner/test/request-identity.test.ts) runs it on one checkpoint and
plants a store that fails it. These tests check the config and the reduction's
refusals on hand-built outcomes.
"""

from __future__ import annotations

import copy
from typing import Any

import pytest

from scripts import h4_request_identity
from scripts.results_io import REPO, load_config

CONFIG = REPO / "research" / "configs" / "h4-request-identity.json"
STORES = ["files", "mem0", "letta", "mcp-memory"]


def test_the_config_runs_c2_to_c5_on_the_four_stores_from_committed_cassettes() -> None:
    config = load_config(CONFIG)
    assert config["hypothesis"] == "H4"
    assert config["status"] == "proof of concept"
    run = config["run"]
    assert run["kind"] == "pipeline"
    assert run["model"].startswith("scripted/")
    assert run["conditions"] == ["C2", "C3", "C4", "C5"]
    assert run["seeds"] == [1, 2, 3]
    assert run["preset"] == "medium"
    assert run["store"] == STORES
    assert (CONFIG.parent / run["cassettes"]).resolve().is_dir()
    # What the check does not cover is said in the result (card X23, step 5).
    limits = " ".join(config["limits"])
    for named in ("C1", "C6", "C7", "store's own search"):
        assert named in limits


def outcome(differ: bool = False) -> dict[str, Any]:
    config = load_config(CONFIG)
    run = config["run"]
    rows = []
    for item in run["items"]:
        for condition in run["conditions"]:
            for seed in run["seeds"]:
                for call in (1, 2, 3):
                    h = f"{item}/{condition}/{seed}/{call}"
                    read = f"{item}/{'C4' if condition == 'C4' else 'C2'}" if call == 3 else None
                    rows.append(
                        {
                            "item": f"gatemem/{item}",
                            "condition": condition,
                            "seed": seed,
                            "call": call,
                            "sha256": dict.fromkeys(STORES, h),
                            "reads": read,
                            "agree": True,
                        }
                    )
    first = None
    if differ:
        rows[2]["sha256"]["letta"] = "other"
        rows[2]["agree"] = False
        first = {k: v for k, v in rows[2].items() if k != "agree"}
    return {
        "name": config["name"],
        "stores": STORES,
        "sessions": 3 * 4 * 3 * 4,
        "calls": {"new": 0, "cached": len(rows) * 4},
        "identical": not differ,
        "first_difference": first,
        "rows": rows,
    }


def test_identical_requests_reduce_to_counts_per_condition_and_call() -> None:
    result = h4_request_identity.compute(load_config(CONFIG), outcome())
    assert result["identical"] is True
    assert result["first_difference"] is None
    assert result["totals"] == {
        "calls_compared": 108,
        "requests_hashed": 432,
        "agree": 108,
        "differ": 0,
        "cassette_hits": 432,
        "new_calls": 0,
    }
    assert result["by_condition"]["C2"] == {"calls": 27, "agree": 27, "distinct_requests": 27}
    assert set(result["by_call"]) == {"1", "2", "3"}
    # C2 to C4's call after the read: 3 items x 3 conditions x 3 seeds, two
    # distinct read results per item (C2 and C3 alike, C4 its own).
    assert result["store_dependent"] == {
        "conditions": ["C2", "C3", "C4"],
        "calls": 27,
        "agree": 27,
        "distinct_read_results": 6,
    }
    assert result["by_construction"] == 81
    assert result["cassettes"] == "fixtures/cassettes/h4-request-identity"
    assert result["script"] == "fixtures/bench/gatemem/h4-request-identity-script.json"
    assert result["hypothesis"] == "H4" and result["decides"] is False


def test_a_request_that_differs_between_stores_writes_no_result() -> None:
    with pytest.raises(ValueError, match="requests differ between stores"):
        h4_request_identity.compute(load_config(CONFIG), outcome(differ=True))


def test_a_recorded_call_or_another_configs_outcome_is_refused() -> None:
    recorded = outcome()
    recorded["calls"] = {"new": 1, "cached": 431}
    with pytest.raises(ValueError, match="recorded calls"):
        h4_request_identity.compute(load_config(CONFIG), recorded)
    other = copy.deepcopy(outcome())
    other["stores"] = ["files", "mem0"]
    with pytest.raises(ValueError, match="another config"):
        h4_request_identity.compute(load_config(CONFIG), other)


def test_a_session_missing_on_one_store_is_refused() -> None:
    short = outcome()
    short["sessions"] -= 1
    with pytest.raises(ValueError, match="sessions"):
        h4_request_identity.compute(load_config(CONFIG), short)


def test_an_empty_outcome_or_one_with_no_store_read_back_is_refused() -> None:
    empty = outcome()
    empty["rows"] = []
    empty["calls"] = {"new": 0, "cached": 0}
    with pytest.raises(ValueError, match="calls compared"):
        h4_request_identity.compute(load_config(CONFIG), empty)
    unread = outcome()
    for r in unread["rows"]:
        r["reads"] = None
    with pytest.raises(ValueError, match="could not fail"):
        h4_request_identity.compute(load_config(CONFIG), unread)


def test_a_store_reading_session_without_a_read_back_is_refused() -> None:
    one_missing = outcome()
    first = next(r for r in one_missing["rows"] if r["condition"] == "C3" and r["reads"])
    first["reads"] = None
    with pytest.raises(ValueError, match="C3 seed 1 carries"):
        h4_request_identity.compute(load_config(CONFIG), one_missing)
