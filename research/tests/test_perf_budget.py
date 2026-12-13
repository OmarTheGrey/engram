"""The plane-overhead result (card X15): percentiles, the budget, and the rerun check.

The suite itself is TypeScript (packages/core/bench, tested by
packages/core/test/bench/count.test.ts); these tests feed perf_budget.py
small synthetic samples files, so they need no node and no timing.
"""

from __future__ import annotations

import copy
import hashlib
import json
from collections.abc import Mapping
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from scripts import perf_budget
from scripts.results_io import REPO, dumps_result, load_config

PRESETS = ["strict", "medium", "permissive"]
OPS = ["write", "write-deny", "read"]
SUITE = {
    "stores": ["fake"],
    "sizes": [100],
    "presets": PRESETS,
    "hits": 10,
    "at": "2026-11-21T12:00:00Z",
    "iterations": {"100": 4},
    "warmup": 1,
}
MACHINE = {"cpu": "cpu", "cores": 2, "memory_bytes": 1, "os": "os", "arch": "x64"}
Q = {"prepares": 1, "statements": 2, "rows": 3, "execs": 0, "transactions": 1}
START = {"items": 100, "events": 100}


def config(percentiles: list[float] | None = None) -> dict[str, Any]:
    return {
        "hypothesis": "none",
        "filed_under": "synthetic",
        "samples": "samples.jsonl",
        "suite": SUITE,
        "percentiles": percentiles or [50, 99, 99.9],
        "baseline_of": {
            "write": {"op": "sqlite-write"},
            "write-deny": {"op": "sqlite-write"},
            "read": {"op": "sqlite-read"},
        },
        "tolerance": {
            "median_band": 3.0,
            "baseline_band": 4.0,
            "aggregate_band": 1.5,
            "machine_keys": ["cpu", "cores", "memory_bytes", "os", "arch"],
        },
        "budget": [
            {
                "name": "read",
                "store": "fake",
                "size": 100,
                "preset": "medium",
                "op": "read",
                "stat": "p99",
                "limit_ms": 10.0,
                "max_ratio": 100.0,
            }
        ],
        "notes": ["synthetic"],
    }


def cell(
    store: str, preset: str | None, op: str, samples: list[float], queries: Any
) -> dict[str, Any]:
    return {
        "record": "cell",
        "store": store,
        "size": 100,
        "preset": preset,
        "op": op,
        "iterations": len(samples),
        "warmup": 1,
        "samples_ms": samples,
        "queries": queries,
        "start": START,
    }


def records(
    scale: Mapping[tuple[str, str], float] | float = 1.0,
    queries: Any = Q,
    machine: Any = MACHINE,
    node: str = "v24",
) -> list[dict[str, Any]]:
    """A samples file; `scale` multiplies every cell, or the plane cells it names."""
    header = {
        "record": "header",
        "suite": SUITE,
        "node": node,
        "tinybench": "6.2.3",
        "machine": machine,
    }

    def factor(preset: str, op: str) -> float:
        return scale if isinstance(scale, float) else scale.get((preset, op), 1.0)

    plane = [
        cell(
            "fake",
            preset,
            op,
            [factor(preset, op) * v for v in (4.0, 1.0, 2.0, 3.0)],
            queries,
        )
        for preset in PRESETS
        for op in OPS
    ]
    every = scale if isinstance(scale, float) else 1.0
    base = [
        cell("sqlite", None, op, [every * v for v in (0.1, 0.2, 0.3, 0.4)], None)
        for op in ("sqlite-write", "sqlite-read")
    ]
    return [
        header,
        *base,
        {"record": "populate", "store": "fake", "size": 100, "ms": 500.0},
        *plane,
    ]


def write(path: Path, lines: list[dict[str, Any]]) -> Path:
    path.write_text("".join(json.dumps(r) + "\n" for r in lines), encoding="utf-8")
    return path


def check(tmp_path: Path, new: list[dict[str, Any]]) -> list[str]:
    old = write(tmp_path / "old.jsonl", records())
    return perf_budget.rerun_check(config(), old, write(tmp_path / "new.jsonl", new))


def test_percentile_is_numpys_linear_interpolation() -> None:
    samples = sorted([3.0, 1.0, 7.5, 2.25, 10.0, 0.5, 4.0])
    for q in (0, 25, 50, 90, 99, 99.9, 100):
        assert perf_budget.percentile(samples, q) == pytest.approx(np.percentile(samples, q))


def test_the_result_has_percentiles_ratios_population_and_budget(tmp_path: Path) -> None:
    result = perf_budget.build(config(), write(tmp_path / "s.jsonl", records()))
    assert result["hypothesis"] == "none"
    read = next(c for c in result["cells"] if c["op"] == "read" and c["preset"] == "medium")
    assert read["p50_ms"] == pytest.approx(2.5)
    assert read["n"] == 4 and read["queries"] == Q and read["start"] == START
    over = next(o for o in result["overhead"] if o["op"] == "read")
    assert over["baseline_op"] == "sqlite-read"
    assert over["p50_ratio"] == pytest.approx(2.5 / 0.25)
    assert set(over) >= {"p50_ratio", "p99_ratio", "p999_ratio"}
    assert result["population"] == [
        {"store": "fake", "size": 100, "seconds": 0.5, "mean_write_ms": 5.0}
    ]
    [rule] = result["budget"]
    assert rule["met"] is True and rule["measured_ms"] == pytest.approx(
        perf_budget.percentile([1.0, 2.0, 3.0, 4.0], 99)
    )


def test_the_overhead_follows_the_configs_percentiles(tmp_path: Path) -> None:
    without_99 = config([50, 99.9])
    without_99["budget"][0]["stat"] = "p999"
    result = perf_budget.build(without_99, write(tmp_path / "s.jsonl", records()))
    for row in result["overhead"]:
        assert "p99_ratio" not in row and {"p50_ratio", "p999_ratio"} <= set(row)
    assert all("p99_ms" not in c for c in result["cells"])


def test_the_baseline_a_cell_is_compared_with_comes_from_the_config(tmp_path: Path) -> None:
    other = config()
    other["baseline_of"]["write-deny"] = {"op": "sqlite-read"}
    result = perf_budget.build(other, write(tmp_path / "s.jsonl", records()))
    deny = next(o for o in result["overhead"] if o["op"] == "write-deny")
    assert deny["baseline_op"] == "sqlite-read"


def test_a_budget_over_its_limit_is_not_met(tmp_path: Path) -> None:
    tight = config()
    tight["budget"][0]["limit_ms"] = 1.0
    result = perf_budget.build(tight, write(tmp_path / "s.jsonl", records()))
    assert result["budget"][0]["met"] is False


def test_the_result_is_byte_stable(tmp_path: Path) -> None:
    path = write(tmp_path / "s.jsonl", records())
    first = dumps_result(perf_budget.build(config(), path))
    assert dumps_result(perf_budget.build(config(), path)) == first


def test_samples_of_another_suite_block_are_refused(tmp_path: Path) -> None:
    other = config()
    other["suite"] = {**SUITE, "hits": 5}
    with pytest.raises(ValueError, match="another suite block"):
        perf_budget.build(other, write(tmp_path / "s.jsonl", records()))


def test_the_rerun_check_passes_inside_both_bands(tmp_path: Path) -> None:
    assert check(tmp_path, records(scale=1.4)) == []


def test_one_cell_outside_the_per_cell_band_fails(tmp_path: Path) -> None:
    problems = check(tmp_path, records(scale={("medium", "read"): 3.2}))
    assert problems == [
        "('fake', 100, 'medium', 'read'): median moved by 3.200, outside 1/3.0 to 3.0"
    ]


def test_a_bare_cell_is_judged_by_the_wider_baseline_band(tmp_path: Path) -> None:
    new = records()
    for r in new:
        if r.get("op") == "sqlite-read":
            r["samples_ms"] = [3.5 * v for v in r["samples_ms"]]
    assert check(tmp_path, new) == []
    for r in new:
        if r.get("op") == "sqlite-read":
            r["samples_ms"] = [1.2 * v for v in r["samples_ms"]]
    problems = check(tmp_path, new)
    assert problems == [
        "('sqlite', 100, '', 'sqlite-read'): median moved by 4.200, outside 1/4.0 to 4.0"
    ]


def test_every_read_cell_twice_as_slow_fails_on_the_geometric_mean(tmp_path: Path) -> None:
    """Review finding X15-3: the per-cell band admits 2x, the aggregate band does not."""
    slow = records(scale={(p, "read"): 2.0 for p in PRESETS})
    problems = check(tmp_path, slow)
    assert problems == ["read: the geometric mean of its median ratios is 2.000, above 1.5"]


def test_every_cell_faster_passes_the_one_sided_aggregate_band(tmp_path: Path) -> None:
    """The lead's decision after the fix pass: a faster run is not a regression."""
    fast = records(scale={(p, op): 0.4 for p in PRESETS for op in OPS})
    assert check(tmp_path, fast) == []


def test_the_rerun_check_fails_on_a_changed_query_count(tmp_path: Path) -> None:
    problems = check(tmp_path, records(queries={**Q, "rows": 4}))
    assert len(problems) == 9 and all("queries differ" in p for p in problems)


def test_the_rerun_check_fails_on_a_changed_starting_log(tmp_path: Path) -> None:
    new = records()
    for r in new:
        if r.get("store") == "fake" and r.get("op") == "read":
            r["start"] = {"items": 101, "events": 100}
    problems = check(tmp_path, new)
    assert len(problems) == 3 and all("start differ" in p for p in problems)


def test_the_rerun_check_refuses_another_machine(tmp_path: Path) -> None:
    elsewhere = copy.deepcopy(MACHINE) | {"cpu": "another cpu"}
    [problem] = check(tmp_path, records(machine=elsewhere))
    assert problem.startswith("cpu differs") and "not compared across machines" in problem


def test_the_rerun_check_refuses_another_node_version(tmp_path: Path) -> None:
    [problem] = check(tmp_path, records(node="v26"))
    assert problem.startswith("node differs")


def test_the_committed_samples_match_the_committed_config() -> None:
    committed = load_config(REPO / "research/configs/perf-budget.json")
    header, _, cells = perf_budget.read_samples(REPO / committed["samples"])
    assert header["suite"] == committed["suite"]
    assert len(cells) > 0 and all("start" in c for c in cells)


# Card GV2: the guard's latency table from the open-loop harness's samples
# (packages/core/bench/guard.ts). Synthetic samples files again: the cells'
# numbers are planted, so the statistics, the sufficiency rule, the verdict
# and the workload check are tested without node and without timing.

STAGES = ["resolve", "fetch", "filter", "rank", "record"]
WORKLOAD = {"name": "guard-workload", "seed": 1}
PROTOCOL = {
    "backends": ["sqlite"],
    "runs": 5,
    "samples_per_run": 2000,
    "min_samples": 10000,
    "min_runs": 5,
    "bootstrap": {"resamples": 200, "seed": 7, "level": 0.95},
}
QUIET = {"cpu_busy_max": 0.1, "other_node_max": 0}


def guard_config(tmp_path: Path, workload: Mapping[str, Any] = WORKLOAD) -> dict[str, Any]:
    path = tmp_path / "guard-workload.json"
    path.write_text(json.dumps(workload), encoding="utf-8")
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    base = config()
    base["guard"] = {
        "workload": {"path": str(path), "sha256": digest},
        "samples": "guard-samples.jsonl",
        "level": {"p99_ms": 50.0, "p50_ms": 10.0, "items": 100000, "guards_per_second": 20},
        "stages_ms": {
            "resolve": 2,
            "fetch": 15,
            "filter": 5,
            "rank": 10,
            "record": 8,
            "margin": 10,
        },
        "protocol": PROTOCOL,
        "quiet": QUIET,
        "tolerance": {"median_band": 2.0, "p99_band": 3.0, "machine_keys": ["cpu", "cores"]},
        "notes": ["synthetic"],
    }
    return base


def guard_run(
    size: int,
    rate: float,
    run: int,
    latencies: list[float],
    *,
    lag: float = 0.0,
    quiet: bool = True,
    status: str = "complete",
    stages: Mapping[str, float] | None = None,
) -> dict[str, Any]:
    """A run whose guards answer `latencies` ms after their intended send time, sent `lag` late."""
    per = stages or {s: 1.0 for s in STAGES}
    intended = [i * 1000.0 / rate for i in range(len(latencies))]
    return {
        "record": "guard-run",
        "backend": "sqlite",
        "size": size,
        "rate": rate,
        "run": run,
        "status": status,
        "quiet": {"ok": quiet, "before": {"cpu_busy": 0.01}, "during": {"cpu_busy_mean": 0.05}},
        "gc": {"count": 1, "total_ms": 2.0, "max_ms": 2.0, "pauses": [[10.0, 2.0, "minor"]]},
        "planned": len(latencies),
        "completed": len(latencies),
        "guards": {
            "intended_ms": intended,
            "sent_ms": [t + lag for t in intended],
            "arrived_ms": [t + v for t, v in zip(intended, latencies, strict=True)],
            "service_ms": [min(v, 1.0) for v in latencies],
            "status": [200] * len(latencies),
            **{f"{s}_ms": [per[s]] * len(latencies) for s in STAGES},
            "rows": [10] * len(latencies),
            "statements": [5] * len(latencies),
            "returned": [10] * len(latencies),
        },
        "writes": {"intended_ms": [], "sent_ms": [], "arrived_ms": [], "status": []},
    }


def guard_header(cfg: Mapping[str, Any]) -> dict[str, Any]:
    return {
        "record": "guard-header",
        "workload_sha256": cfg["guard"]["workload"]["sha256"],
        "protocol": cfg["guard"]["protocol"],
        "quiet": cfg["guard"]["quiet"],
        "overrides": {},
        "node": "v24",
        "machine": MACHINE,
        "backends": {"sqlite": {"journal_mode": "wal", "synchronous": 2}},
    }


def probe(size: int, stages: Mapping[str, float]) -> dict[str, Any]:
    n = 30
    return {
        "record": "guard-probe",
        "backend": "sqlite",
        "size": size,
        "calls": n,
        "service_ms": [sum(stages.values())] * n,
        **{f"{s}_ms": [stages[s] + 0.001 * i for i in range(n)] for s in STAGES},
        "rows": [1] * n,
        "statements": [5] * n,
    }


def cell_runs(
    size: int, rate: float, value: float, runs: int = 5, per_run: int = 2000, **kw: Any
) -> list[dict[str, Any]]:
    """`runs` runs whose latencies are `value`, with a spread of plus or minus a tenth."""
    spread = [value * (0.9 + 0.2 * i / (per_run - 1)) for i in range(per_run)]
    return [guard_run(size, rate, r, spread, **kw) for r in range(runs)]


def guard_result(tmp_path: Path, records: list[dict[str, Any]]) -> dict[str, Any]:
    cfg = guard_config(tmp_path)
    samples = write(tmp_path / "s.jsonl", records_x15())
    guard = write(tmp_path / "g.jsonl", [guard_header(cfg), *records])
    return perf_budget.build(cfg, samples, guard)


def records_x15() -> list[dict[str, Any]]:
    return records()


def gcell(result: Mapping[str, Any], size: int, rate: float) -> dict[str, Any]:
    return next(c for c in result["guard"]["cells"] if c["size"] == size and c["rate"] == rate)


def test_a_guard_cell_has_p50_and_p99_overall_and_per_stage_with_intervals(
    tmp_path: Path,
) -> None:
    result = guard_result(tmp_path, cell_runs(1000, 20, 5.0))
    c = gcell(result, 1000, 20)
    assert c["status"] == "measured" and c["n"] == 10000 and c["runs"] == 5
    assert c["latency"]["p50_ms"] == pytest.approx(5.0, rel=0.01)
    assert c["latency"]["p99_ms"] == pytest.approx(5.49, rel=0.01)
    for name in ("latency", "service", *STAGES):
        block = c[name] if name in ("latency", "service") else c["stages"][name]
        for q in ("p50", "p99"):
            lo, hi = block[f"{q}_interval_ms"]
            assert lo <= block[f"{q}_ms"] <= hi
    assert c["holds_p99"] is True


def test_fewer_than_10000_samples_or_five_runs_is_insufficient_never_a_number(
    tmp_path: Path,
) -> None:
    short = cell_runs(1000, 20, 5.0, per_run=1999)
    four = cell_runs(1000, 40, 5.0, runs=4, per_run=2500)
    result = guard_result(tmp_path, [*short, *four])
    for rate in (20, 40):
        c = gcell(result, 1000, rate)
        assert c["status"] == "insufficient"
        assert "latency" not in c and "stages" not in c and c["holds_p99"] is None
        text = json.dumps(c)
        assert "p99_ms" not in text and "p50_ms" not in text


def test_latency_is_taken_from_the_intended_send_time_on_a_planted_stall(
    tmp_path: Path,
) -> None:
    """A stall delays the sends: a closed-loop reading (arrival minus send) would show 1 ms."""
    runs = []
    for r in range(5):
        lat = [1.0] * 2000
        # 2 percent of each run's requests wait behind a 200 ms stall before being sent.
        for i in range(0, 2000, 50):
            lat[i] = 201.0
        run = guard_run(1000, 20, r, lat)
        g = run["guards"]
        g["sent_ms"] = [a - 1.0 for a in g["arrived_ms"]]
        runs.append(run)
    c = gcell(guard_result(tmp_path, runs), 1000, 20)
    assert c["latency"]["p99_ms"] > 150
    assert c["send_lag"]["p99_ms"] > 150
    assert c["holds_p99"] is False


def test_met_is_judged_only_at_100000_items_and_20_guards_a_second(tmp_path: Path) -> None:
    good = cell_runs(100000, 20, 5.0)
    small = cell_runs(1000, 20, 5.0)
    other_rate = cell_runs(100000, 40, 5.0)
    result = guard_result(tmp_path, [*good, *small, *other_rate])
    assert gcell(result, 100000, 20)["verdict"] == "met"
    assert gcell(result, 1000, 20)["verdict"] == "no target"
    assert gcell(result, 100000, 40)["verdict"] == "no target"
    [judged] = result["guard"]["level"]["judged"]
    assert judged == {"backend": "sqlite", "verdict": "met"}


def test_the_judged_cell_misses_on_its_p99_its_median_or_an_overload(tmp_path: Path) -> None:
    slow_tail = cell_runs(100000, 20, 5.0)
    for run in slow_tail:
        run["guards"]["arrived_ms"][-30:] = [t + 90.0 for t in run["guards"]["intended_ms"][-30:]]
    assert gcell(guard_result(tmp_path, slow_tail), 100000, 20)["verdict"] == "missed"
    slow_median = cell_runs(100000, 20, 12.0)
    assert gcell(guard_result(tmp_path, slow_median), 100000, 20)["verdict"] == "missed"
    overloaded = [guard_run(100000, 20, 0, [900.0] * 30, status="overloaded")]
    c = gcell(guard_result(tmp_path, overloaded), 100000, 20)
    assert c["status"] == "overloaded" and c["verdict"] == "missed" and "latency" not in c


def test_a_loaded_machine_is_said_and_not_judged(tmp_path: Path) -> None:
    runs = cell_runs(100000, 20, 5.0)
    runs[2]["quiet"]["ok"] = False
    c = gcell(guard_result(tmp_path, runs), 100000, 20)
    assert c["quiet"] is False and c["verdict"] == "not judged: the machine was not quiet"


def test_the_highest_rate_at_which_p99_holds(tmp_path: Path) -> None:
    runs = [
        *cell_runs(1000, 20, 5.0),
        *cell_runs(1000, 40, 20.0),
        *cell_runs(1000, 80, 60.0),
    ]
    result = guard_result(tmp_path, runs)
    [row] = result["guard"]["highest_rate"]
    assert row == {
        "backend": "sqlite",
        "size": 1000,
        "guards_per_second": 40,
        "next_tried": 80,
    }


def test_stage_shares_come_from_the_probe(tmp_path: Path) -> None:
    stages = {"resolve": 4.0, "fetch": 4.0, "filter": 1.0, "rank": 1.0, "record": 10.0}
    result = guard_result(tmp_path, [probe(1000, stages)])
    [work] = result["guard"]["work"]
    assert work["size"] == 1000 and work["calls"] == 30
    shares = {s: work["stages"][s]["share"] for s in STAGES}
    assert shares["record"] == pytest.approx(0.5, abs=0.01)
    assert work["stages"]["fetch"]["proposed_ms"] == 15
    assert sum(shares.values()) == pytest.approx(1.0)


def test_the_workload_files_hash_is_checked_against_the_config(tmp_path: Path) -> None:
    cfg = guard_config(tmp_path)
    Path(cfg["guard"]["workload"]["path"]).write_text('{"changed": true}', encoding="utf-8")
    samples = write(tmp_path / "s.jsonl", records())
    guard = write(tmp_path / "g.jsonl", [guard_header(cfg)])
    with pytest.raises(ValueError, match="workload file's sha256"):
        perf_budget.build(cfg, samples, guard)


def test_guard_samples_of_another_workload_are_refused(tmp_path: Path) -> None:
    cfg = guard_config(tmp_path)
    header = guard_header(cfg) | {"workload_sha256": "0" * 64}
    samples = write(tmp_path / "s.jsonl", records())
    guard = write(tmp_path / "g.jsonl", [header])
    with pytest.raises(ValueError, match="another workload"):
        perf_budget.build(cfg, samples, guard)


def test_without_guard_samples_the_result_is_card_x15s_byte_for_byte(tmp_path: Path) -> None:
    samples = write(tmp_path / "s.jsonl", records())
    plain = dumps_result(perf_budget.build(config(), samples))
    with_block = dumps_result(perf_budget.build(guard_config(tmp_path), samples))
    assert with_block == plain
    assert "guard" not in json.loads(plain)


def test_the_guard_rerun_check_compares_measured_cells_within_the_bands(tmp_path: Path) -> None:
    cfg = guard_config(tmp_path)
    old = write(tmp_path / "old.jsonl", [guard_header(cfg), *cell_runs(1000, 20, 5.0)])
    near = write(tmp_path / "near.jsonl", [guard_header(cfg), *cell_runs(1000, 20, 8.0)])
    assert perf_budget.guard_rerun_check(cfg, old, near) == []
    far = write(tmp_path / "far.jsonl", [guard_header(cfg), *cell_runs(1000, 20, 20.0)])
    problems = perf_budget.guard_rerun_check(cfg, old, far)
    assert len(problems) == 2 and all("outside 1/" in p for p in problems)
    other = guard_header(cfg) | {"machine": MACHINE | {"cpu": "another"}}
    elsewhere = write(tmp_path / "elsewhere.jsonl", [other, *cell_runs(1000, 20, 5.0)])
    [problem] = perf_budget.guard_rerun_check(cfg, old, elsewhere)
    assert problem.startswith("cpu differs")


def test_the_guard_result_is_byte_stable(tmp_path: Path) -> None:
    runs = [*cell_runs(1000, 20, 5.0), probe(1000, {s: 1.0 for s in STAGES})]
    first = dumps_result(guard_result(tmp_path, runs))
    assert dumps_result(guard_result(tmp_path, runs)) == first
