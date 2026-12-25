"""Card GV22: research/scripts/guard_load.py on planted samples (no soak run).

The admission check (every item an answer under load returned is one the same
call admits unloaded), the percentiles and their intervals, the shares cut by
deadline and refused by admission, and the capacity arithmetic, each on
numbers small enough to check by hand.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from scripts import guard_load
from scripts.results_io import REPO, load_config

CONFIG = REPO / "research/configs/guard-load.json"


def answers(rows: list[tuple[list[str], list[str]]]) -> list[dict[str, Any]]:
    return [
        {"asker": f"person:asker-{i:03d}", "returned": r, "admitted": a}
        for i, (r, a) in enumerate(rows)
    ]


def test_the_admission_check_counts_every_item_returned_under_load_and_refused_unloaded() -> None:
    clean = answers([(["a", "b"], ["a", "b", "c"]), ([], []), (["c"], ["c"])])
    assert guard_load.admission_violations(clean) == (0, [])
    planted = answers([(["a", "x"], ["a"]), (["c"], ["c"]), (["y", "z"], [])])
    count, examples = guard_load.admission_violations(planted)
    assert count == 3
    assert examples[0] == {"asker": "person:asker-000", "item": "x"}
    # A capped list need not be the unloaded list's prefix: order and cut do not matter.
    assert guard_load.admission_violations(answers([(["c", "a"], ["a", "b", "c"])]))[0] == 0


def test_percentiles_are_numpys_default_and_the_interval_is_seeded() -> None:
    values = [float(v) for v in range(1, 101)]
    assert guard_load.percentile(values, 50) == pytest.approx(50.5)
    assert guard_load.percentile(values, 99) == pytest.approx(99.01)
    assert guard_load.percentile(values, 99.9) == pytest.approx(99.901)
    lo, hi = guard_load.interval(values, 99, resamples=200, seed=7, level=0.95)
    again = guard_load.interval(values, 99, resamples=200, seed=7, level=0.95)
    assert (lo, hi) == again
    assert lo is not None and hi is not None
    assert lo <= guard_load.percentile(values, 99) <= hi
    assert guard_load.interval([], 50, resamples=10, seed=1, level=0.95) == (None, None)


def rate_record() -> dict[str, Any]:
    # Ten guards: six decided (one of them cut by its deadline), two refused by
    # admission (overloaded and rate), one cut at the lock by its deadline, one errored.
    rules = [
        "medium/read/person",
        "medium/read/person",
        "medium/read/person",
        "medium/read/person",
        "medium/read/person",
        "medium/read/person",
        "engram/guard/overloaded",
        "engram/guard/rate",
        "engram/guard/deadline",
        None,
    ]
    return {
        "record": "rate",
        "rate": 40,
        "seconds": 1,
        "planned": 10,
        "guards": {
            "latency_ms": [1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 0.5, 0.5, 20.0, None],
            "status": [200] * 9 + [500],
            "rule": rules,
            "decided": [True] * 6 + [False] * 4,
            "complete": [True] * 5 + [False] + [False] * 3 + [False],
            "returned": [2] * 6 + [0] * 4,
        },
        "load": {"seconds": 1, "other_mean": 0.2, "other_worst": 0.4, "harness_mean": 1.0},
    }


def guards_of(errored: int = 0, decided: int = 6, guards: int = 10) -> dict[str, Any]:
    """A rate's record of so many guards: decided, then unanswered, then refused."""
    refused = guards - decided - errored
    record = rate_record()
    record["guards"] = {
        "latency_ms": [1.0] * decided + [None] * errored + [0.5] * refused,
        "status": [200] * decided + [0] * errored + [200] * refused,
        "rule": ["medium/read/person"] * decided
        + [None] * errored
        + ["engram/guard/overloaded"] * refused,
        "decided": [True] * decided + [False] * (guards - decided),
        "complete": [True] * decided + [False] * (guards - decided),
        "returned": [1] * decided + [0] * (guards - decided),
    }
    return record


def test_a_rate_row_gives_percentiles_of_decided_guards_and_the_shares() -> None:
    row = guard_load.rate_row(rate_record(), resamples=100, seed=1, level=0.95)
    assert row["rate"] == 40
    assert row["answered"] == 9
    assert row["errored"] == 1
    assert row["decided"] == 6
    assert row["p50_ms"]["value"] == pytest.approx(3.5)
    assert row["refused_by_admission"] == {"overloaded": 1, "rate": 1, "share": pytest.approx(0.2)}
    # Cut by deadline: one decided guard cut short, one at the lock.
    assert row["cut_by_deadline"] == {"decided_cut": 1, "at_lock": 1, "share": pytest.approx(0.2)}


def test_the_capacity_arithmetic() -> None:
    inputs = {
        "decided": 1000,
        "log_bytes": 2_000_000,
        "events": 1100,
        "server_cpu_s": 4.0,
    }
    model = {
        "rate_per_second": 20,
        "days_per_month": 30,
        "core_hour_usd": 0.05,
        "guard_model": {
            "input_tokens": 1000,
            "output_tokens": 30,
            "input_usd": 0.18,
            "output_usd": 0.18,
        },
    }
    c = guard_load.capacity(inputs, model)
    assert c["bytes_per_guard"] == pytest.approx(2000.0)
    assert c["events_per_guard"] == pytest.approx(1.1)
    assert c["guards_per_month"] == 20 * 86400 * 30
    assert c["events_per_month"] == pytest.approx(1.1 * 20 * 86400 * 30)
    assert c["disk_bytes_per_month"] == pytest.approx(2000.0 * 20 * 86400 * 30)
    assert c["cpu_seconds_per_guard"] == pytest.approx(0.004)
    # 0.004 s a guard, a million guards is 4,000 core-seconds, 1.111 core-hours.
    assert c["usd_per_million_decisions"] == pytest.approx(4000 / 3600 * 0.05)
    # 1,000 input and 30 output tokens a call at 0.18 dollars a million each.
    assert c["guard_model_usd_per_million_calls"] == pytest.approx(1000 * 0.18 + 30 * 0.18)


def test_the_config_states_what_the_card_needs() -> None:
    config = load_config(CONFIG)
    assert config["card"] == "GV22"
    assert config["admission"] == {
        "queue": 64,
        "share": 8,
        "rate": {"per_second": 10, "burst": 20},
        "wait_ms": 1000,
    }
    assert min(config["rates"]) > config["level_guards_per_second"] == 20
    # The smoke run also overloads, so the refusals' path is run each time.
    assert min(config["smoke"]["rates"]) == 40
    assert max(config["smoke"]["rates"]) >= 250
    assert config["max_errored_share"] == 0.01
    assert config["result"] == "research/results/gv-guard-load.json"
    assert config["loaded"].startswith(".engram/")
    # The workload is card GV2's, named by its sha256.
    assert config["workload"]["path"] == "research/configs/guard-workload.json"


def test_only_the_configs_full_run_is_a_result() -> None:
    config = load_config(CONFIG)
    full = {"smoke": False, "allow_loaded": False} | {k: config[k] for k in guard_load.SHAPE}
    assert guard_load.is_result(full, config) is True
    for change in (
        {"smoke": True},
        {"allow_loaded": True},
        {"rates": [40]},
        {"seconds": 5},
        {"size": 1000},
        {"admission": None},
    ):
        assert guard_load.is_result(full | change, config) is False


def test_quiet_is_judged_from_other_processes_cores() -> None:
    limits = {"other_cores_mean_max": 1.0, "other_cores_worst_second_max": 2.5}
    load = {"seconds": 60, "other_mean": 1.0, "other_worst": 2.5}
    assert guard_load.quiet(load, limits) is True
    assert guard_load.quiet(load | {"other_mean": 1.1}, limits) is False
    assert guard_load.quiet(load | {"other_worst": 2.6}, limits) is False
    assert guard_load.quiet(load | {"seconds": 0}, limits) is False


@pytest.mark.parametrize(
    ("change", "verdict"),
    [
        ({}, "holds"),
        ({"answers": answers([(["a", "x"], ["a"])])}, "fails"),
        ({"admitted_whole": 0}, "not measured"),
        ({"reach_moves": 3}, "fails"),
        ({"rate": 80}, "not measured"),
        # The review's run: 951 of 2,160 guards with no answer and 9 decided, yet it said holds.
        ({"errored": 951, "decided": 9, "guards": 2160}, "not measured"),
        ({"errored": 21, "decided": 1000, "guards": 2100}, "holds"),
        ({"errored": 22, "decided": 1000, "guards": 2100}, "not measured"),
        ({"errored": 0, "decided": 0, "guards": 2100}, "not measured"),
    ],
)
def test_the_admission_check_holds_only_when_every_answer_was_replayed_and_admitted(
    tmp_path: Path, change: dict[str, Any], verdict: str
) -> None:
    run = guards_of(**{k: change.pop(k) for k in ("errored", "decided", "guards") if k in change})
    samples = tmp_path / "samples.jsonl"
    out = tmp_path / "result.json"
    header = {
        "record": "guard-load-header",
        "smoke": True,
        "allow_loaded": True,
        "rates": [40],
        "machine": {"cores": 8},
    }
    check = {
        "record": "check",
        "rate": 40,
        "reach_moves": 2,
        "new_item_writes": 2,
        "admitted_whole": 6,
        "answers": [],
    } | change
    capacity = {
        "record": "capacity",
        "rate": 40,
        "decided": 6,
        "log_bytes": 6000,
        "events": 6,
        "server_cpu_s": 0.1,
    }
    end = {"record": "guard-load-end"}
    samples.write_text(
        "\n".join(json.dumps(r) for r in [header, run, check, capacity, end]) + "\n",
        encoding="utf-8",
    )
    result = guard_load.result_of(load_config(CONFIG), samples)
    assert result["admission_check"]["verdict"] == verdict
    assert result["admission_check"]["holds"] is (verdict == "holds")
    assert result["admission_check"]["violations"] == (1 if change.get("answers") else 0)
    assert result["is_result"] is False
    args = ["--config", str(CONFIG), "--samples", str(samples), "--out", str(out)]
    assert guard_load.main(args) == (0 if verdict == "holds" else 1)
