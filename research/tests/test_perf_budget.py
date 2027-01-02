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
# rule, the read history axis, the load figures and the workload check are
# tested without node and without timing.

STAGES = ["resolve", "fetch", "filter", "rank", "record"]
QUIET = {
    "other_cores_mean_max": 0.5,
    "other_cores_worst_second_max": 2.0,
    "calibration_seconds": 60,
}
SWEEP = {"runs": 3, "seconds": 30, "min_guards_per_run": 150, "min_samples": 400, "min_runs": 3}
WORKLOAD = {
    "name": "guard-workload",
    "quiet": QUIET,
    "verdict": {"rule": "the rule", "runs": 10, "guards_per_run": 1200, "sweep": SWEEP},
}
PROTOCOL = {
    "backends": ["sqlite"],
    "runs": 10,
    "samples_per_run": 1200,
    "min_samples": 10000,
    "min_runs": 10,
    "bootstrap": {"resamples": 200, "seed": 7, "level": 0.95},
    "sweep": SWEEP,
}
LEVEL = {
    "p99_ms": 50.0,
    "p50_ms": 10.0,
    "items": 100000,
    "history": 100000,
    "guards_per_second": 20,
}
QUIET_FIGURES = {
    "other_mean": 0.1,
    "other_worst": 0.4,
    "harness_mean": 1.5,
    "seconds": 10,
}


PROPOSED = {"status": "proposed", **QUIET, "confirmed_from": None, "decision": None}
CALIBRATION = {
    "record": "guard-calibration",
    "seconds": 60,
    "other_mean": 0.05,
    "other_worst": 0.3,
    "harness_mean": 0.02,
}


def calibration_sha(source: Mapping[str, Any]) -> str:
    """The calibration's sha256: its four figures as canonical JSON (sorted keys, no spaces)."""
    figures = {k: source[k] for k in ("seconds", "other_mean", "other_worst", "harness_mean")}
    text = json.dumps(figures, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def decision_entry(tmp_path: Path, kind: str, body: str, name: str = "limits") -> Path:
    """A log entry in a docs/log folder, of type `kind`, whose body is `body`."""
    folder = tmp_path / "docs" / "log"
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"2026-12-15-gv2-{kind}-{name}.md"
    path.write_text(
        f"---\ndate: 2026-12-15\ntype: {kind}\ncard: GV2\n---\n\n**What.** {body}\n",
        encoding="utf-8",
    )
    return path


def confirmed(
    tmp_path: Path,
    mean: float = 0.5,
    worst: float = 2.0,
    source: Mapping[str, Any] = CALIBRATION,
) -> dict[str, Any]:
    """Confirmed quiet limits, from the calibration `source`, with their decision entry."""
    decision = decision_entry(tmp_path, "decision", calibration_sha(source))
    return {
        "status": "confirmed",
        "other_cores_mean_max": mean,
        "other_cores_worst_second_max": worst,
        "confirmed_from": {k: v for k, v in source.items() if k != "record"},
        "decision": str(decision),
    }


def guard_config(
    tmp_path: Path,
    workload: Mapping[str, Any] = WORKLOAD,
    limits: Mapping[str, Any] = PROPOSED,
) -> dict[str, Any]:
    path = tmp_path / "guard-workload.json"
    path.write_text(json.dumps(workload), encoding="utf-8")
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    limits_path = tmp_path / "guard-quiet-limits.json"
    limits_path.write_text(json.dumps(limits), encoding="utf-8")
    base = config()
    base["guard"] = {
        "workload": {"path": str(path), "sha256": digest},
        "quiet_limits": {
            "path": str(limits_path),
            "sha256": hashlib.sha256(limits_path.read_bytes()).hexdigest(),
        },
        "samples": "guard-samples.jsonl",
        "level": LEVEL,
        "stages_ms": {
            "resolve": 2,
            "fetch": 15,
            "filter": 5,
            "rank": 10,
            "record": 8,
            "margin": 10,
        },
        "protocol": PROTOCOL,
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
    history: int = 100000,
    lag: float = 0.0,
    quiet: bool = True,
    status: str = "complete",
    guard_outcomes: list[str] | None = None,
    write_outcomes: list[str] | None = None,
) -> dict[str, Any]:
    """A run whose guards answer `latencies` ms after their intended send time, sent `lag` late."""
    intended = [i * 1000.0 / rate for i in range(len(latencies))]
    outcomes = guard_outcomes or ["completed"] * len(latencies)
    writes = write_outcomes or ["completed", "completed"]
    figures = QUIET_FIGURES if quiet else QUIET_FIGURES | {"other_mean": 1.2}
    return {
        "record": "guard-run",
        "backend": "sqlite",
        "size": size,
        "history": history,
        "rate": rate,
        "run": run,
        "status": status,
        "quiet": {"ok": quiet, "before": figures, "during": figures},
        "gc": {"count": 1, "total_ms": 2.0, "max_ms": 2.0, "pauses": [[10.0, 2.0, "minor"]]},
        "adoption": {"passes": [[0.0, 30.0]]},
        "distinct": {"askers": 190, "questions": 700},
        "planned": len(latencies),
        "guards": {
            "intended_ms": intended,
            "sent_ms": [t + lag for t in intended],
            "arrived_ms": [t + v for t, v in zip(intended, latencies, strict=True)],
            "service_ms": [min(v, 1.0) for v in latencies],
            "status": [200 if o == "completed" else 500 for o in outcomes],
            "outcome": outcomes,
            **{f"{s}_ms": [1.0] * len(latencies) for s in STAGES},
            "rows": [10] * len(latencies),
            "statements": [5] * len(latencies),
            "returned": [10] * len(latencies),
        },
        "writes": {
            "intended_ms": [1.0] * len(writes),
            "outcome": writes,
            "status": [200 if o == "completed" else 500 for o in writes],
        },
        "errors": ["500 the store failed"] if "errored" in outcomes + writes else [],
    }


IDENTITY = {
    "workload_sha256": "w",
    "harness_sha256": "h",
    "plane_sha256": "p",
    "backend_config_sha256": "b",
    "head_commit": "c",
    "presets_sha256": "s",
    "lockfile_sha256": "l",
    "node": "v24",
    "sqlite": "3.51.2",
    "sqlite_settings": {"journal_mode": "wal", "synchronous": 2},
    "postgres": None,
    "postgres_settings": None,
    "machine": MACHINE,
}


def ends(
    records: list[dict[str, Any]], identity: Mapping[str, Any] = IDENTITY
) -> list[dict[str, Any]]:
    """The records with an end-of-cell record after each cell's runs, as the harness writes them."""
    out: list[dict[str, Any]] = []
    keys: list[tuple[Any, ...]] = []
    for r in records:
        out.append(r)
        if r.get("record") == "guard-run":
            k = (r["backend"], r["size"], r["history"], r["rate"])
            if k not in keys:
                keys.append(k)
    for backend, size, history, rate in keys:
        out.append(
            {
                "record": "guard-cell-end",
                "backend": backend,
                "size": size,
                "history": history,
                "rate": rate,
                "identity": dict(identity),
            }
        )
    return out


def guard_header(cfg: Mapping[str, Any]) -> dict[str, Any]:
    return {
        "record": "guard-header",
        "identity": IDENTITY,
        "workload_sha256": cfg["guard"]["workload"]["sha256"],
        "protocol": cfg["guard"]["protocol"],
        "quiet": QUIET,
        "retrieval": "index",
        "overrides": {},
        "node": "v24",
        "machine": MACHINE,
        "backends": {"sqlite": {"journal_mode": "wal", "synchronous": 2}},
    }


def probe(
    size: int,
    stages: Mapping[str, float],
    *,
    history: int = 100000,
    work: float | None = None,
    capacity: float = 100.0,
    quiet: bool = True,
) -> dict[str, Any]:
    n = 30
    figures = QUIET_FIGURES if quiet else QUIET_FIGURES | {"other_mean": 1.2}
    return {
        "record": "guard-probe",
        "backend": "sqlite",
        "size": size,
        "history": history,
        "calls": n,
        "quiet": {"ok": quiet, "before": figures, "during": figures},
        "route_ms": [sum(stages.values()) + 1] * n,
        "guards": {
            "service_ms": [work if work is not None else sum(stages.values())] * n,
            **{f"{s}_ms": [stages[s] + 0.001 * i for i in range(n)] for s in STAGES},
            "rows": [1] * n,
            "statements": [5] * n,
        },
        "writes": {"service_ms": [40.0] * 5, "outcome": ["completed"] * 5},
        "export": {"on_ms": [5.4, 5.6, 5.5, 5.5], "off_ms": [5.0, 5.0, 5.1, 4.9]},
        "adoption": {"first_pass_ms": 120.0, "first_pass_events": 50, "passes": []},
        "capacity": capacity,
        "errors": [],
    }


def cell_runs(
    size: int, rate: float, value: float, runs: int = 10, per_run: int = 1200, **kw: Any
) -> list[dict[str, Any]]:
    """`runs` runs whose latencies are `value`, with a spread of plus or minus a tenth."""
    spread = [value * (0.9 + 0.2 * i / (per_run - 1)) for i in range(per_run)]
    return [guard_run(size, rate, r, spread, **kw) for r in range(runs)]


def guard_result(
    tmp_path: Path, records: list[dict[str, Any]], limits: Mapping[str, Any] = PROPOSED
) -> dict[str, Any]:
    cfg = guard_config(tmp_path, limits=limits)
    samples = write(tmp_path / "s.jsonl", records_x15())
    guard = write(tmp_path / "g.jsonl", [guard_header(cfg), *ends(records)])
    return perf_budget.build(cfg, samples, guard)


def records_x15() -> list[dict[str, Any]]:
    return records()


def gcell(
    result: Mapping[str, Any], size: int, rate: float, history: int = 100000
) -> dict[str, Any]:
    return next(
        c
        for c in result["guard"]["cells"]
        if c["size"] == size and c["rate"] == rate and c["history"] == history
    )


GOOD_PROBE = {s: 1.0 for s in STAGES}


def test_a_guard_cell_has_p50_and_p99_overall_and_per_stage_with_intervals(
    tmp_path: Path,
) -> None:
    result = guard_result(tmp_path, cell_runs(1000, 20, 5.0))
    c = gcell(result, 1000, 20)
    assert c["status"] == "measured" and c["n"] == 12000 and c["runs"] == 10
    assert c["latency"]["p50_ms"] == pytest.approx(5.0, rel=0.01)
    assert c["latency"]["p99_ms"] == pytest.approx(5.49, rel=0.01)
    for name in ("latency", "service", *STAGES):
        block = c[name] if name in ("latency", "service") else c["stages"][name]
        for q in ("p50", "p99"):
            lo, hi = block[f"{q}_interval_ms"]
            assert lo <= block[f"{q}_ms"] <= hi
    assert c["holds_p99"] == "yes"
    assert c["distinct_askers_mean"] == 190


def test_fewer_than_10000_samples_or_ten_runs_is_insufficient_never_a_number(
    tmp_path: Path,
) -> None:
    short = cell_runs(1000, 20, 5.0, per_run=999)
    nine = cell_runs(1000, 20, 5.0, runs=9, per_run=1500, history=0)
    result = guard_result(tmp_path, [*short, *nine])
    for history in (100000, 0):
        c = gcell(result, 1000, 20, history=history)
        assert c["status"] == "insufficient"
        assert "latency" not in c and "stages" not in c and c["holds_p99"] is None
        text = json.dumps(c)
        assert "p99_ms" not in text and "p50_ms" not in text


def test_latency_is_taken_from_the_intended_send_time_on_a_planted_stall(
    tmp_path: Path,
) -> None:
    """A stall delays the sends: a closed-loop reading (arrival minus send) would show 1 ms."""
    runs = []
    for r in range(10):
        lat = [1.0] * 1200
        # 2 percent of each run's requests wait behind a 200 ms stall before being sent.
        for i in range(0, 1200, 50):
            lat[i] = 201.0
        run = guard_run(1000, 20, r, lat)
        g = run["guards"]
        g["sent_ms"] = [a - 1.0 for a in g["arrived_ms"]]
        runs.append(run)
    c = gcell(guard_result(tmp_path, runs), 1000, 20)
    assert c["latency"]["p99_ms"] > 150
    assert c["send_lag"]["p99_ms"] > 150
    assert c["holds_p99"] == "no"


def test_the_verdict_is_given_only_at_100000_items_100000_read_events_and_20_a_second(
    tmp_path: Path,
) -> None:
    good = cell_runs(100000, 20, 5.0)
    small = cell_runs(1000, 20, 5.0)
    no_history = cell_runs(100000, 20, 5.0, history=0)
    other_rate = cell_runs(100000, 40, 5.0)
    result = guard_result(
        tmp_path,
        [CALIBRATION, *good, *small, *no_history, *other_rate, probe(100000, GOOD_PROBE)],
        confirmed(tmp_path),
    )
    assert gcell(result, 100000, 20)["verdict"] == "met"
    assert gcell(result, 1000, 20)["verdict"] == "no target"
    assert gcell(result, 100000, 20, history=0)["verdict"] == "no target"
    assert gcell(result, 100000, 40)["verdict"] == "sweep, not judged"
    [judged] = result["guard"]["level"]["judged"]
    assert judged == {"backend": "sqlite", "verdict": "met"}


def test_met_missed_and_inconclusive_by_the_intervals(tmp_path: Path) -> None:
    """Finding 5: met only when both upper ends are under; missed when a lower end is over."""
    p = probe(100000, GOOD_PROBE)
    limits = confirmed(tmp_path)

    def verdict(runs: list[dict[str, Any]]) -> dict[str, Any]:
        return gcell(guard_result(tmp_path, [CALIBRATION, *runs, p], limits), 100000, 20)

    assert verdict(cell_runs(100000, 20, 5.0))["verdict"] == "met"
    assert verdict(cell_runs(100000, 20, 12.0))["verdict"] == "missed"
    # Half the runs a little under the median's limit, half a little over: the interval spans it.
    spans = [*cell_runs(100000, 20, 9.0, runs=5), *cell_runs(100000, 20, 11.0, runs=5)]
    for k, run in enumerate(spans):
        run["run"] = k
    c = verdict(spans)
    lo, hi = c["latency"]["p50_interval_ms"]
    assert lo < 10 < hi
    assert c["verdict"] == "inconclusive"


def test_an_errored_request_makes_the_cell_errored_and_missed(tmp_path: Path) -> None:
    """Finding 4: a cell whose writes failed adds no write load and can never be met."""
    p = probe(100000, GOOD_PROBE)
    runs = cell_runs(100000, 20, 5.0)
    runs[3]["writes"] = {
        "intended_ms": [1.0, 2.0],
        "outcome": ["errored", "errored"],
        "status": [500, 500],
    }
    runs[3]["errors"] = ["500 the store failed"]
    c = gcell(guard_result(tmp_path, [*runs, p]), 100000, 20)
    assert c["status"] == "errored" and c["errored"] == 2
    assert c["verdict"] == "missed: a request errored"
    assert c["first_errors"] == ["500 the store failed"]
    assert "latency" not in c and c["holds_p99"] == "no"


def test_an_overload_is_missed_whatever_the_machine(tmp_path: Path) -> None:
    """Finding 2: a loaded machine cannot explain a run that overloaded."""
    overloaded = [
        guard_run(100000, 20, 0, [900.0] * 30, status="overloaded", quiet=False),
    ]
    c = gcell(guard_result(tmp_path, overloaded), 100000, 20)
    assert c["status"] == "overloaded" and c["verdict"] == "missed: overloaded"


def test_a_probe_that_breaks_the_level_is_missed_whatever_the_machine(tmp_path: Path) -> None:
    runs = cell_runs(100000, 20, 5.0, quiet=False)
    slow = probe(100000, GOOD_PROBE, work=720.0, capacity=1.2)
    c = gcell(guard_result(tmp_path, [*runs, slow]), 100000, 20)
    assert c["verdict"].startswith("missed: the probe's median work per guard, 720.0 ms")
    no_room = probe(100000, GOOD_PROBE, work=5.0, capacity=12.0)
    c = gcell(guard_result(tmp_path, [*runs, no_room]), 100000, 20)
    assert c["verdict"].startswith("missed: the probe's capacity, 12.00 guards a second")


def test_a_loaded_machine_explains_only_what_it_could(tmp_path: Path) -> None:
    runs = cell_runs(100000, 20, 12.0)
    runs[2]["quiet"]["during"] = QUIET_FIGURES | {"other_mean": 1.2}
    c = gcell(guard_result(tmp_path, [*runs, probe(100000, GOOD_PROBE)]), 100000, 20)
    assert c["quiet"] is False and c["verdict"] == "not judged: the machine was not quiet"


def test_each_cell_records_its_load_figures_in_cores(tmp_path: Path) -> None:
    runs = cell_runs(1000, 20, 5.0)
    runs[4]["quiet"]["during"] = QUIET_FIGURES | {"other_mean": 0.3, "other_worst": 1.7}
    c = gcell(guard_result(tmp_path, runs), 1000, 20)
    assert c["load"] == {
        "before_other_mean_cores": 0.1,
        "before_other_worst_second_cores": 0.4,
        "during_other_mean_cores": 0.3,
        "during_other_worst_second_cores": 1.7,
        "harness_mean_cores": 1.5,
    }
    assert c["adoption"]["passes"] == 10


def test_the_highest_rate_at_which_p99_holds_per_history(tmp_path: Path) -> None:
    runs = [
        *cell_runs(1000, 20, 5.0, history=0),
        *cell_runs(1000, 40, 20.0, history=0, runs=3, per_run=1200),
        *cell_runs(1000, 80, 60.0, history=0, runs=3, per_run=2400),
    ]
    result = guard_result(tmp_path, runs)
    [row] = result["guard"]["highest_rate"]
    assert row == {
        "backend": "sqlite",
        "size": 1000,
        "history": 0,
        "guards_per_second": 40,
        "status": "indicative: sweep, not judged",
        "guards": 3600,
        "runs": 3,
        "next_tried": 80,
        "next_holds": "no",
        "how": "the highest rate whose p99 held under 50 ms, from 3600 guards over 3 runs "
        "(indicative: sweep, not judged); the next rate tried, 80 a second, did not hold",
    }


def test_a_sweep_cell_takes_the_smaller_sample_and_is_never_judged(tmp_path: Path) -> None:
    """Only 20 a second takes the full sample; the sweep only locates capacity."""
    sweep = cell_runs(100000, 40, 5.0, runs=3, per_run=150)
    c = gcell(guard_result(tmp_path, [*sweep, probe(100000, GOOD_PROBE)]), 100000, 40)
    assert c["role"] == "sweep, not judged" and c["status"] == "measured"
    assert c["n"] == 450 and c["verdict"] == "sweep, not judged"
    lo, hi = c["latency"]["p99_interval_ms"]
    assert lo <= c["latency"]["p99_ms"] <= hi
    small = cell_runs(1000, 10, 5.0, runs=3, per_run=100, history=0)
    s = gcell(guard_result(tmp_path, small), 1000, 10, history=0)
    assert s["status"] == "insufficient" and "latency" not in s
    judged = cell_runs(1000, 20, 5.0, runs=3, per_run=150, history=0)
    j = gcell(guard_result(tmp_path, judged), 1000, 20, history=0)
    assert j["role"] == "judged sample" and j["status"] == "insufficient"


def test_the_workload_files_sample_sizes_must_agree_with_the_protocol(tmp_path: Path) -> None:
    other = dict(WORKLOAD) | {
        "verdict": {"rule": "r", "runs": 5, "guards_per_run": 2000, "sweep": SWEEP}
    }
    cfg = guard_config(tmp_path, other)
    samples = write(tmp_path / "s.jsonl", records())
    guard = write(tmp_path / "g.jsonl", [guard_header(cfg)])
    with pytest.raises(ValueError, match="sample sizes"):
        perf_budget.build(cfg, samples, guard)


def test_the_work_table_comes_from_the_probe(tmp_path: Path) -> None:
    stages = {"resolve": 4.0, "fetch": 4.0, "filter": 1.0, "rank": 1.0, "record": 10.0}
    result = guard_result(tmp_path, [probe(1000, stages, history=0)])
    [work] = result["guard"]["work"]
    assert (work["size"], work["history"], work["calls"]) == (1000, 0, 30)
    shares = {s: work["stages"][s]["share"] for s in STAGES}
    assert shares["record"] == pytest.approx(0.5, abs=0.01)
    assert work["stages"]["fetch"]["proposed_ms"] == 15
    assert work["write_work_p50_ms"] == 40.0
    assert work["export"]["cost_median_ms"] == pytest.approx(0.5)
    lo, hi = work["export"]["cost_interval_ms"]
    assert lo <= 0.5 <= hi
    assert work["adoption"]["first_pass_events"] == 50


def test_the_workload_files_hash_is_checked_against_the_config(tmp_path: Path) -> None:
    cfg = guard_config(tmp_path)
    Path(cfg["guard"]["workload"]["path"]).write_text('{"changed": true}', encoding="utf-8")
    samples = write(tmp_path / "s.jsonl", records())
    guard = write(tmp_path / "g.jsonl", [guard_header(cfg)])
    with pytest.raises(ValueError, match="workload file's sha256"):
        perf_budget.build(cfg, samples, guard)


def test_guard_samples_of_another_workload_or_other_quiet_limits_are_refused(
    tmp_path: Path,
) -> None:
    cfg = guard_config(tmp_path)
    samples = write(tmp_path / "s.jsonl", records())
    other = write(tmp_path / "g.jsonl", [guard_header(cfg) | {"workload_sha256": "0" * 64}])
    with pytest.raises(ValueError, match="another workload"):
        perf_budget.build(cfg, samples, other)
    lax = write(tmp_path / "h.jsonl", [guard_header(cfg) | {"quiet": {"other_cores_mean_max": 9}}])
    with pytest.raises(ValueError, match="other quiet limits"):
        perf_budget.build(cfg, samples, lax)


def test_without_guard_samples_the_result_is_card_x15s_byte_for_byte(tmp_path: Path) -> None:
    samples = write(tmp_path / "s.jsonl", records())
    plain = dumps_result(perf_budget.build(config(), samples))
    with_block = dumps_result(perf_budget.build(guard_config(tmp_path), samples))
    assert with_block == plain
    assert "guard" not in json.loads(plain)


def test_a_narrowed_protocol_is_marked_a_smoke(tmp_path: Path) -> None:
    cfg = guard_config(tmp_path)
    samples = write(tmp_path / "s.jsonl", records())
    header = guard_header(cfg) | {"overrides": {"runs": 2, "sizes": [1000]}}
    guard = write(tmp_path / "g.jsonl", [header])
    table = perf_budget.build(cfg, samples, guard)["guard"]
    assert table["narrowed"] == ["runs"]
    assert table["status"].startswith("smoke: the protocol was narrowed (runs); not a result")
    parts = guard_header(cfg) | {"overrides": {"sizes": [1000], "histories": [0]}}
    table = perf_budget.build(cfg, samples, write(tmp_path / "p.jsonl", [parts]))["guard"]
    assert table["status"] == "measured under the protocol"


def test_a_table_found_by_the_planes_own_match_is_no_result(tmp_path: Path) -> None:
    """The lead's word of 2027-01-02: the table measures the product's default, the text index."""
    cfg = guard_config(tmp_path)
    samples = write(tmp_path / "s.jsonl", records())
    header = guard_header(cfg)
    table = perf_budget.build(cfg, samples, write(tmp_path / "i.jsonl", [header]))["guard"]
    assert (table["retrieval"], table["status"]) == ("index", "measured under the protocol")
    asked = header | {"retrieval": "plane", "overrides": {"retrieval": "plane"}}
    # A header from before it names no search, and was the plane's own match.
    older = {k: v for k, v in header.items() if k != "retrieval"}
    for name, h in (("p", asked), ("o", older)):
        table = perf_budget.build(cfg, samples, write(tmp_path / f"{name}.jsonl", [h]))["guard"]
        assert (table["retrieval"], table["narrowed"]) == ("plane", ["retrieval"])
        assert "not a result" in table["status"]


def test_the_guard_rerun_check_compares_measured_cells_within_the_bands(tmp_path: Path) -> None:
    cfg = guard_config(tmp_path)
    old = write(tmp_path / "old.jsonl", [guard_header(cfg), *ends(cell_runs(1000, 20, 5.0))])
    near = write(tmp_path / "near.jsonl", [guard_header(cfg), *ends(cell_runs(1000, 20, 8.0))])
    assert perf_budget.guard_rerun_check(cfg, old, near) == []
    far = write(tmp_path / "far.jsonl", [guard_header(cfg), *ends(cell_runs(1000, 20, 20.0))])
    problems = perf_budget.guard_rerun_check(cfg, old, far)
    assert len(problems) == 2 and all("outside 1/" in p for p in problems)
    other = guard_header(cfg) | {"machine": MACHINE | {"cpu": "another"}}
    elsewhere = write(tmp_path / "elsewhere.jsonl", [other, *ends(cell_runs(1000, 20, 5.0))])
    [problem] = perf_budget.guard_rerun_check(cfg, old, elsewhere)
    assert problem.startswith("cpu differs")


def test_a_probe_on_a_loaded_machine_gives_missed_only_at_twice_the_limit(tmp_path: Path) -> None:
    """Second review, finding 4: load can explain a probe near the limit, not one far past it."""
    runs = cell_runs(100000, 20, 5.0)
    near_loaded = probe(100000, GOOD_PROBE, work=15.0, quiet=False)
    c = gcell(guard_result(tmp_path, [*runs, near_loaded]), 100000, 20)
    assert c["verdict"] == "not judged: the probe was not quiet"
    near_quiet = probe(100000, GOOD_PROBE, work=15.0, quiet=True)
    c = gcell(guard_result(tmp_path, [*runs, near_quiet]), 100000, 20)
    assert c["verdict"].startswith("missed: the probe's median work per guard, 15.0 ms")
    far_loaded = probe(100000, GOOD_PROBE, work=25.0, quiet=False)
    c = gcell(guard_result(tmp_path, [*runs, far_loaded]), 100000, 20)
    assert c["verdict"].startswith("missed: the probe's median work per guard, 25.0 ms")
    slow_loaded = probe(100000, GOOD_PROBE, work=5.0, capacity=15.0, quiet=False)
    c = gcell(guard_result(tmp_path, [*runs, slow_loaded]), 100000, 20)
    assert c["verdict"] == "not judged: the probe was not quiet"
    no_room = probe(100000, GOOD_PROBE, work=5.0, capacity=9.0, quiet=False)
    c = gcell(guard_result(tmp_path, [*runs, no_room]), 100000, 20)
    assert c["verdict"].startswith("missed: the probe's capacity")


def test_capacity_is_indicative_and_says_what_it_rests_on(tmp_path: Path) -> None:
    """Second review, finding 5: no interval, its guards, sweep, not judged; inconclusive said."""
    runs = [
        *cell_runs(1000, 20, 5.0, history=0, runs=3, per_run=150),
        *cell_runs(1000, 40, 5.0, history=0, runs=3, per_run=150),
    ]
    spans = [
        *cell_runs(1000, 80, 45.0, history=0, runs=1, per_run=150),
        *cell_runs(1000, 80, 56.0, history=0, runs=2, per_run=150),
    ]
    for k, run in enumerate(spans):
        run["run"] = k
    result = guard_result(tmp_path, [*runs, *spans])
    [row] = result["guard"]["highest_rate"]
    assert row["guards_per_second"] == 40
    assert row["status"] == "indicative: sweep, not judged"
    assert row["guards"] == 450 and row["runs"] == 3
    assert "interval" not in json.dumps(row)
    assert row["next_tried"] == 80 and row["next_holds"] == "inconclusive"
    assert "was inconclusive" in row["how"] and "did not hold" not in row["how"]
    assert row["warning"] == (
        "the judged cell at 20 a second is insufficient while a sweep cell above it appears to hold"
    )


def test_every_cell_needs_its_end_record_and_one_identity(tmp_path: Path) -> None:
    """Second review, findings 2 and 3: no cell without its end, none of another identity."""
    cfg = guard_config(tmp_path)
    samples = write(tmp_path / "s.jsonl", records())
    torn = write(tmp_path / "torn.jsonl", [guard_header(cfg), *cell_runs(1000, 20, 5.0)])
    with pytest.raises(ValueError, match="end record"):
        perf_budget.build(cfg, samples, torn)
    other = IDENTITY | {"presets_sha256": "another"}
    mixed = write(
        tmp_path / "mixed.jsonl",
        [guard_header(cfg), *ends(cell_runs(1000, 20, 5.0), identity=other)],
    )
    with pytest.raises(ValueError, match="presets_sha256"):
        perf_budget.build(cfg, samples, mixed)


def test_an_abandoned_request_in_a_run_not_overloaded_makes_the_cell_missed(tmp_path: Path) -> None:
    """Third review, finding 1: no outcome is left out of a percentile silently."""
    runs = cell_runs(100000, 20, 5.0)
    runs[4]["guards"]["outcome"][-1] = "abandoned"
    runs[4]["guards"]["status"][-1] = 0
    c = gcell(guard_result(tmp_path, [*runs, probe(100000, GOOD_PROBE)]), 100000, 20)
    assert c["status"] == "abandoned" and c["abandoned"] == 1
    assert c["verdict"] == "missed: a request was abandoned"
    assert "latency" not in c and c["holds_p99"] == "no"


def test_the_idle_calibration_is_a_field_of_the_table(tmp_path: Path) -> None:
    calibration = {
        "record": "guard-calibration",
        "seconds": 60,
        "other_mean": 0.42,
        "other_worst": 1.1,
        "harness_mean": 0.3,
    }
    table = guard_result(tmp_path, [calibration, *cell_runs(1000, 20, 5.0, history=0)])["guard"]
    assert table["calibration"] == {
        "seconds": 60,
        "other_mean_cores": 0.42,
        "other_worst_second_cores": 1.1,
        "harness_mean_cores": 0.3,
    }
    none = guard_result(tmp_path, cell_runs(1000, 20, 5.0, history=0))["guard"]
    assert none["calibration"] is None


def test_each_part_binds_what_it_first_shows_and_the_head_commit_is_not_compared(
    tmp_path: Path,
) -> None:
    cfg = guard_config(tmp_path)
    samples = write(tmp_path / "s.jsonl", records())
    pg = IDENTITY | {"postgres": "17.6", "postgres_settings": {"fsync": "on"}}
    part = {"record": "guard-part", "overrides": {}, "backends": {}}
    later = {"record": "guard-part", "overrides": {}, "backends": {}}
    ok = write(
        tmp_path / "ok.jsonl",
        [
            guard_header(cfg),
            part | {"identity": pg | {"head_commit": "d"}},
            *ends(cell_runs(1000, 20, 5.0), identity=pg),
        ],
    )
    perf_budget.build(cfg, samples, ok)
    moved = write(
        tmp_path / "moved.jsonl",
        [
            guard_header(cfg),
            part | {"identity": pg},
            later | {"identity": pg | {"postgres": "17.7"}},
        ],
    )
    with pytest.raises(ValueError, match="postgres"):
        perf_budget.build(cfg, samples, moved)


# Fourth review, finding 1: met needs a recorded calibration and confirmed
# limits; quiet is recomputed from each run's figures under the limits in force.

NOT_CONFIRMED = "within the target, limits not confirmed"


def judged_cell(
    tmp_path: Path, records: list[dict[str, Any]], limits: Mapping[str, Any] = PROPOSED
) -> tuple[dict[str, Any], dict[str, Any]]:
    result = guard_result(tmp_path, [*records, probe(100000, GOOD_PROBE)], limits)
    return gcell(result, 100000, 20), result["guard"]


def test_a_table_with_no_calibration_never_says_met(tmp_path: Path) -> None:
    c, table = judged_cell(tmp_path, cell_runs(100000, 20, 5.0))
    assert c["verdict"] == NOT_CONFIRMED and c["latency"]["p99_ms"] < 50
    assert table["quiet_limits"]["confirmed_for_this_table"] is False
    # Limits confirmed from a calibration this table does not hold change nothing.
    c, table = judged_cell(tmp_path, cell_runs(100000, 20, 5.0), confirmed(tmp_path))
    assert c["verdict"] == NOT_CONFIRMED
    assert table["quiet_limits"]["why_not_confirmed"] == "this table records no calibration"
    other = CALIBRATION | {"other_mean": 0.06}
    c, table = judged_cell(tmp_path, [other, *cell_runs(100000, 20, 5.0)], confirmed(tmp_path))
    assert c["verdict"] == NOT_CONFIRMED
    assert table["quiet_limits"]["why_not_confirmed"] == (
        "the limits were confirmed from another calibration than this table's"
    )


def test_a_calibration_with_proposed_limits_never_says_met(tmp_path: Path) -> None:
    c, table = judged_cell(tmp_path, [CALIBRATION, *cell_runs(100000, 20, 5.0)])
    assert c["verdict"] == NOT_CONFIRMED
    assert table["quiet_limits"]["why_not_confirmed"] == "the limits are proposed"
    assert table["quiet_limits"]["judged_under"]["status"] == "proposed"
    # The misses stand whatever the limits' status.
    c, _ = judged_cell(tmp_path, [CALIBRATION, *cell_runs(100000, 20, 12.0)])
    assert c["verdict"] == "missed"


def test_a_calibration_and_confirmed_limits_say_met_where_the_figures_allow(
    tmp_path: Path,
) -> None:
    limits = confirmed(tmp_path)
    c, table = judged_cell(tmp_path, [CALIBRATION, *cell_runs(100000, 20, 5.0)], limits)
    assert c["verdict"] == "met"
    q = table["quiet_limits"]
    assert q["confirmed_for_this_table"] is True and q["why_not_confirmed"] is None
    assert (
        q["judged_under"]["sha256"]
        == hashlib.sha256(json.dumps(limits).encode("utf-8")).hexdigest()
    )
    assert q["judged_under"]["confirmed_from"] == q["calibration"]
    assert q["changed_after_measurement"] is False
    loaded = cell_runs(100000, 20, 5.0, quiet=False)
    c, _ = judged_cell(tmp_path, [CALIBRATION, *loaded], limits)
    assert c["verdict"] == "not judged: the machine was not quiet"


def test_quiet_is_recomputed_under_the_limits_in_force_not_read_from_the_flag(
    tmp_path: Path,
) -> None:
    """A run quiet under the proposed limits (0.5) and loaded under the confirmed ones (0.3)."""
    runs = cell_runs(100000, 20, 5.0)
    runs[6]["quiet"]["during"] = QUIET_FIGURES | {"other_mean": 0.4}
    assert runs[6]["quiet"]["ok"] is True
    tight = confirmed(tmp_path, mean=0.3)
    c, table = judged_cell(tmp_path, [CALIBRATION, *runs], tight)
    assert c["quiet_at_measurement"] is True and c["quiet"] is False
    assert c["verdict"] == "not judged: the machine was not quiet"
    assert table["quiet_limits"]["changed_after_measurement"] is True
    assert table["quiet_limits"]["at_measurement"]["other_cores_mean_max"] == 0.5
    # The frozen flag is not judged by either way: recorded loaded, figures quiet.
    flagged = cell_runs(100000, 20, 5.0)
    flagged[1]["quiet"]["ok"] = False
    c, _ = judged_cell(tmp_path, [CALIBRATION, *flagged], confirmed(tmp_path))
    assert c["quiet_at_measurement"] is False and c["quiet"] is True and c["verdict"] == "met"
    # So is the probe's.
    loud = probe(100000, GOOD_PROBE, work=15.0)
    loud["quiet"]["during"] = QUIET_FIGURES | {"other_mean": 0.4}
    result = guard_result(tmp_path, [CALIBRATION, *cell_runs(100000, 20, 5.0), loud], tight)
    assert gcell(result, 100000, 20)["verdict"] == "not judged: the probe was not quiet"
    assert result["guard"]["work"][0]["quiet"] is False


def test_confirmed_limits_looser_than_the_rule_allows_are_refused(tmp_path: Path) -> None:
    samples = write(tmp_path / "s.jsonl", records())

    def build(limits: Mapping[str, Any]) -> None:
        cfg = guard_config(tmp_path, limits=limits)
        guard = write(tmp_path / "g.jsonl", [guard_header(cfg), CALIBRATION])
        perf_budget.build(cfg, samples, guard)

    build(confirmed(tmp_path, mean=0.05, worst=0.3))  # at the calibration: allowed
    with pytest.raises(ValueError, match=r"looser than the 0\.5 registered"):
        build(confirmed(tmp_path, mean=0.8))
    with pytest.raises(ValueError, match=r"looser than the 2\.0 registered"):
        build(confirmed(tmp_path, worst=2.5))
    with pytest.raises(ValueError, match="below the idle calibration"):
        build(confirmed(tmp_path, mean=0.04))
    with pytest.raises(ValueError, match="decision entry"):
        build(confirmed(tmp_path) | {"decision": str(tmp_path / "missing.md")})
    with pytest.raises(ValueError, match="confirmed_from"):
        build(confirmed(tmp_path) | {"confirmed_from": None})
    with pytest.raises(ValueError, match="calibration of at least"):
        build(confirmed(tmp_path, source=CALIBRATION | {"seconds": 10}))
    with pytest.raises(ValueError, match="proposed limits are the workload's own"):
        build(PROPOSED | {"other_cores_mean_max": 0.9})


def test_the_quiet_limits_files_hash_is_checked_against_the_config(tmp_path: Path) -> None:
    cfg = guard_config(tmp_path)
    Path(cfg["guard"]["quiet_limits"]["path"]).write_text(
        json.dumps(PROPOSED | {"note": "edited"}), encoding="utf-8"
    )
    samples = write(tmp_path / "s.jsonl", records())
    guard = write(tmp_path / "g.jsonl", [guard_header(cfg)])
    with pytest.raises(ValueError, match="quiet limits file's sha256"):
        perf_budget.build(cfg, samples, guard)


# The fourth verification's two points: the decision entry is checked, and
# the calibration counts only as the measured run's first step.


def test_the_decision_entry_must_be_a_decision_in_docs_log_naming_the_calibrations_sha(
    tmp_path: Path,
) -> None:
    samples = write(tmp_path / "s.jsonl", records())

    def build(decision: Path) -> dict[str, Any]:
        cfg = guard_config(tmp_path, limits=confirmed(tmp_path) | {"decision": str(decision)})
        guard = write(tmp_path / "g.jsonl", [guard_header(cfg), CALIBRATION])
        table: dict[str, Any] = perf_budget.build(cfg, samples, guard)["guard"]
        return table

    sha = calibration_sha(CALIBRATION)
    with pytest.raises(ValueError, match="decision entry"):
        build(REPO / "README.md")
    with pytest.raises(ValueError, match="decision entry"):
        build(decision_entry(tmp_path, "change", f"confirms the limits from {sha}"))
    with pytest.raises(ValueError, match="decision entry"):
        build(decision_entry(tmp_path, "decision", "confirms the limits", name="vague"))
    proper = decision_entry(tmp_path, "decision", f"confirms the limits from {sha}")
    table = build(proper)
    assert table["quiet_limits"]["confirmed_for_this_table"] is True
    assert table["quiet_limits"]["calibration_sha256"] == sha


def test_a_calibration_recorded_after_a_measured_run_never_gives_met(tmp_path: Path) -> None:
    runs = [*cell_runs(100000, 20, 5.0), probe(100000, GOOD_PROBE)]
    c, table = judged_cell(tmp_path, [*runs[:3], CALIBRATION, *runs[3:]], confirmed(tmp_path))
    assert c["verdict"] == NOT_CONFIRMED
    assert table["quiet_limits"]["why_not_confirmed"] == (
        "the calibration was recorded after a measured run, not as its first step"
    )
    c, _ = judged_cell(tmp_path, [CALIBRATION, *runs], confirmed(tmp_path))
    assert c["verdict"] == "met"


def test_the_guard_result_is_byte_stable(tmp_path: Path) -> None:
    runs = [*cell_runs(1000, 20, 5.0), probe(1000, GOOD_PROBE)]
    first = dumps_result(guard_result(tmp_path, runs))
    assert dumps_result(guard_result(tmp_path, runs)) == first


# Card GV8: the parity cells (perf_budget.build_parity), from synthetic samples.

PARITY = {
    "card": "GV8",
    "what": "synthetic",
    "samples": "parity-samples.jsonl",
    "size": 1000,
    "hidden": [1000, 100000],
    "calls": 4,
    "warmup_calls": 1,
    "band": 1.5,
    "why": "synthetic",
}


def parity_config(tmp_path: Path) -> dict[str, Any]:
    cfg = guard_config(tmp_path)
    cfg["guard"]["parity"] = copy.deepcopy(PARITY)
    return cfg


def parity_cell(
    hidden: int,
    route: list[float],
    *,
    backend: str = "sqlite",
    statements: list[int] | None = None,
    rows: list[int] | None = None,
    quiet: bool = True,
    errors: int = 0,
) -> dict[str, Any]:
    n = len(route)
    return {
        "record": "guard-parity",
        "backend": backend,
        "size": 1000,
        "hidden": hidden,
        "calls": n,
        "quiet": {"ok": quiet},
        "route_ms": route,
        "guards": {
            "outcome": ["completed"] * n,
            "service_ms": [r - 1.0 for r in route],
            "statements": statements or [15] * n,
            "rows": rows or [11] * n,
        },
        "errors": [{"error": "x"}] * errors,
    }


def parity_samples(tmp_path: Path, cfg: Mapping[str, Any], cells: list[dict[str, Any]]) -> Path:
    header = {
        "record": "guard-parity-header",
        "card": "GV8",
        "workload_sha256": cfg["guard"]["workload"]["sha256"],
        "parity": cfg["guard"]["parity"],
        "overrides": {},
        "node": "v24",
        "machine": MACHINE,
        "backends": {"sqlite": {}},
    }
    return write(tmp_path / "parity.jsonl", [header, *cells])


def test_without_parity_samples_the_result_is_unchanged_byte_for_byte(tmp_path: Path) -> None:
    samples = write(tmp_path / "s.jsonl", records())
    plain = dumps_result(perf_budget.build(config(), samples))
    with_block = dumps_result(perf_budget.build(parity_config(tmp_path), samples))
    assert with_block == plain
    assert "parity" not in json.loads(plain)


def test_equal_work_and_medians_within_the_band_is_parity(tmp_path: Path) -> None:
    cfg = parity_config(tmp_path)
    path = parity_samples(
        tmp_path,
        cfg,
        [parity_cell(1000, [5.0, 6.0, 7.0, 8.0]), parity_cell(100000, [6.0, 7.0, 8.0, 9.0])],
    )
    block = perf_budget.build_parity(cfg, path)
    sqlite = block["backends"]["sqlite"]
    assert block["status"] == "measured"
    assert sqlite["verdict"] == "parity"
    assert sqlite["work_equal"] is True
    assert [c["route_p50_ms"] for c in sqlite["cells"]] == [6.5, 7.5]
    assert sqlite["cells"][1]["route_ratio"] == round(7.5 / 6.5, 4)


def test_a_guard_whose_statements_or_rows_differ_is_no_parity(tmp_path: Path) -> None:
    cfg = parity_config(tmp_path)
    for differ in (
        parity_cell(100000, [5.0] * 4, statements=[15, 15, 16, 15]),
        parity_cell(100000, [5.0] * 4, rows=[11, 11, 11, 4011]),
    ):
        path = parity_samples(tmp_path, cfg, [parity_cell(1000, [5.0] * 4), differ])
        sqlite = perf_budget.build_parity(cfg, path)["backends"]["sqlite"]
        assert sqlite["work_equal"] is False
        assert sqlite["verdict"] == "no parity"


def test_a_median_outside_the_band_either_way_is_no_parity(tmp_path: Path) -> None:
    cfg = parity_config(tmp_path)
    for slower in ([8.0] * 4, [3.0] * 4):
        path = parity_samples(
            tmp_path, cfg, [parity_cell(1000, [5.0] * 4), parity_cell(100000, slower)]
        )
        assert perf_budget.build_parity(cfg, path)["backends"]["sqlite"]["verdict"] == "no parity"


def test_a_loaded_or_errored_cell_is_not_judged(tmp_path: Path) -> None:
    cfg = parity_config(tmp_path)
    for spoilt in (
        parity_cell(100000, [5.0] * 4, quiet=False),
        parity_cell(100000, [5.0] * 4, errors=1),
    ):
        path = parity_samples(tmp_path, cfg, [parity_cell(1000, [5.0] * 4), spoilt])
        assert perf_budget.build_parity(cfg, path)["backends"]["sqlite"]["verdict"] == "not judged"


def test_parity_samples_of_another_block_or_workload_or_missing_a_count_are_refused(
    tmp_path: Path,
) -> None:
    cfg = parity_config(tmp_path)
    path = parity_samples(
        tmp_path, cfg, [parity_cell(1000, [5.0] * 4), parity_cell(100000, [5.0] * 4)]
    )
    other = copy.deepcopy(cfg)
    other["guard"]["parity"]["band"] = 2.0
    with pytest.raises(ValueError, match="another parity block"):
        perf_budget.build_parity(other, path)
    moved = copy.deepcopy(cfg)
    moved["guard"]["workload"]["sha256"] = "0" * 64
    with pytest.raises(ValueError, match="another workload"):
        perf_budget.build_parity(moved, path)
    short = parity_samples(tmp_path, cfg, [parity_cell(1000, [5.0] * 4)])
    with pytest.raises(ValueError, match="not the block's"):
        perf_budget.build_parity(cfg, short)


def test_the_committed_parity_block_is_hidden_1000_and_100000_at_a_fixed_reach() -> None:
    cfg = load_config(REPO / "research/configs/perf-budget.json")
    p = cfg["guard"]["parity"]
    assert p["hidden"] == [1000, 100000]
    assert (
        p["size"]
        in json.loads((REPO / cfg["guard"]["workload"]["path"]).read_text("utf-8"))["items"]
    )
    assert p["band"] > 1.0
    # Until the cells are measured the result carries no parity block.
    if not (REPO / p["samples"]).exists():
        result = json.loads((REPO / "research/results/h2-perf-budget.json").read_text("utf-8"))
        assert "parity" not in result
