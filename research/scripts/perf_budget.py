"""Plane overhead (card X15): latency percentiles and query counts against bare node:sqlite.

Usage:
    uv run python research/scripts/perf_budget.py \\
        --config research/configs/perf-budget.json --out research/results/h2-perf-budget.json
    uv run python research/scripts/perf_budget.py \\
        --config research/configs/perf-budget.json --measure
    uv run python research/scripts/perf_budget.py \\
        --config research/configs/perf-budget.json --rerun [--fresh <samples.jsonl>]

Timings are not byte-stable, so the work is split in two (AGENTS.md rule 9).
The suite, packages/core/bench/plane-overhead.ts, times Plane.write and
Plane.read with tinybench on the fake and files adapters per store size and
preset, each cell on its own copy of a freshly populated store, beside a bare
node:sqlite baseline, and writes every raw sample in call order, every call's
query counts and each cell's starting log size to the samples file the config
names, which is committed. This script computes the result from those
committed samples, so `make test-repro` regenerates it byte for byte; it
calls no model and runs no suite in that mode.

`--measure` reruns the suite and replaces the committed samples (then the
result is regenerated from them). `--rerun` is the rerun check: it runs the
suite into a temporary file (or into `--fresh`, which it keeps, or reads
`--fresh` when that file exists) and passes when
- every cell's new median lies within the config's per-cell band of the
  committed median (`median_band` for plane cells, `baseline_band` for the
  bare node:sqlite cells, whose sub-millisecond medians move more),
- for each plane op, the geometric mean over its plane cells of the new to
  committed median ratios is at most the config's aggregate band, so a
  regression of every read cell by a factor the per-cell band admits still
  fails; this bound is one-sided, since the check exists to catch
  regressions and a faster run is not one (the per-cell bands stay
  two-sided: a cell that moves that far either way makes the measurement
  suspect),
- and every query count and every cell's starting log size is equal.
It refuses samples from another machine, Node version or tinybench version,
since timings are never compared across them.

Percentiles are linear interpolation between closest ranks (numpy's default,
Hyndman and Fan type 7) over each cell's samples.

Card GV2 adds the guard's latency table (ADR 0073, decision 14), from its own
samples file, the config's `guard.samples`, written by the guard harness
(packages/core/bench/guard.ts) on the workload file the config names by path
and sha256:
    uv run python research/scripts/perf_budget.py \\
        --config research/configs/perf-budget.json --measure-guard [--guard-args '...']
    uv run python research/scripts/perf_budget.py \\
        --config research/configs/perf-budget.json --rerun-guard [--fresh <samples.jsonl>]
`--out` adds the table as the result's `guard` block only when that file
exists (or `--guard-samples` names one), so card X15's result is unchanged
byte for byte until the guard table is measured. See the comment before
GUARD_ENTRY for how the table is computed.
"""

from __future__ import annotations

import argparse
import json
import math
import shlex
import tempfile
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

import numpy as np

from scripts.results_io import REPO, load_config, run_node, sha256_file, write_result

ENTRY = "packages/core/bench/plane-overhead.ts"
Key = tuple[str, int, str, str]


def percentile(samples: Sequence[float], q: float) -> float:
    """The q-th percentile (0 to 100) of sorted samples, linear between closest ranks."""
    if not samples:
        raise ValueError("percentile of no samples")
    h = (len(samples) - 1) * q / 100
    lo = math.floor(h)
    hi = min(lo + 1, len(samples) - 1)
    return samples[lo] + (h - lo) * (samples[hi] - samples[lo])


def pname(q: float) -> str:
    """The field name of a percentile: p50, p99, p999."""
    return "p" + format(q, "g").replace(".", "")


def read_samples(
    path: Path,
) -> tuple[dict[str, Any], list[dict[str, Any]], list[dict[str, Any]]]:
    """The header, the population records and the cells of a samples file."""
    lines = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line]
    if not lines or lines[0].get("record") != "header":
        raise ValueError(f"{path}: the first line is not the suite's header")
    populate = [r for r in lines[1:] if r.get("record") == "populate"]
    cells = [r for r in lines[1:] if r.get("record") == "cell"]
    if len(cells) + len(populate) != len(lines) - 1:
        raise ValueError(f"{path}: a line after the header is neither a cell nor a population")
    return lines[0], populate, cells


def key(cell: Mapping[str, Any]) -> Key:
    return (str(cell["store"]), int(cell["size"]), str(cell["preset"] or ""), str(cell["op"]))


def baseline_key(config: Mapping[str, Any], k: Key) -> Key:
    """The bare node:sqlite cell a plane cell is compared with (the config's `baseline_of`)."""
    return ("sqlite", k[1], "", str(config["baseline_of"][k[3]]["op"]))


def stats(cell: Mapping[str, Any], percentiles: Sequence[float]) -> dict[str, Any]:
    samples = sorted(float(s) for s in cell["samples_ms"])
    if len(samples) != cell["iterations"]:
        raise ValueError(f"{key(cell)}: {len(samples)} samples, not {cell['iterations']}")
    out: dict[str, Any] = {
        "store": cell["store"],
        "size": cell["size"],
        "preset": cell["preset"],
        "op": cell["op"],
        "n": len(samples),
        "mean_ms": sum(samples) / len(samples),
        "min_ms": samples[0],
        "max_ms": samples[-1],
        "queries": cell["queries"],
        "start": cell["start"],
    }
    for q in percentiles:
        out[f"{pname(q)}_ms"] = percentile(samples, q)
    return out


def check_header(header: Mapping[str, Any], config: Mapping[str, Any]) -> None:
    if header["suite"] != config["suite"]:
        raise ValueError(
            "the samples were measured with another suite block than the config's; "
            "rerun the suite (--measure)"
        )


def budget_rows(
    config: Mapping[str, Any], cells: Mapping[Key, dict[str, Any]]
) -> list[dict[str, Any]]:
    """Each budget rule against the measurement: a limit and, if set, a multiple of the baseline."""
    rows = []
    for rule in config["budget"]:
        k = (str(rule["store"]), int(rule["size"]), str(rule["preset"]), str(rule["op"]))
        if k not in cells:
            raise ValueError(f"budget {rule['name']}: no cell {k}")
        stat = f"{rule['stat']}_ms"
        measured = cells[k][stat]
        base = cells[baseline_key(config, k)][stat]
        row: dict[str, Any] = {
            **rule,
            "measured_ms": measured,
            "baseline_ms": base,
            "ratio": measured / base,
        }
        met = True
        if "limit_ms" in rule:
            met = met and measured <= float(rule["limit_ms"])
        if "max_ratio" in rule:
            met = met and measured / base <= float(rule["max_ratio"])
        row["met"] = met
        rows.append(row)
    return rows


def build(
    config: Mapping[str, Any], samples_path: Path, guard_path: Path | None = None
) -> dict[str, Any]:
    """The result: card X15's cells, and card GV2's guard table when guard samples are given."""
    result = build_x15(config, samples_path)
    if guard_path is not None:
        result["guard"] = build_guard(config, guard_path)
    return result


def build_x15(config: Mapping[str, Any], samples_path: Path) -> dict[str, Any]:
    header, populate, raw = read_samples(samples_path)
    check_header(header, config)
    percentiles = [float(q) for q in config["percentiles"]]
    cells = {key(c): stats(c, percentiles) for c in raw}
    if len(cells) != len(raw):
        raise ValueError(f"{samples_path}: a cell appears twice")
    overhead = []
    for k, cell in sorted(cells.items()):
        if k[0] == "sqlite":
            continue
        base = cells[baseline_key(config, k)]
        row: dict[str, Any] = {
            "store": k[0],
            "size": k[1],
            "preset": k[2],
            "op": k[3],
            "baseline_op": base["op"],
            "p50_added_ms": cell["p50_ms"] - base["p50_ms"],
        }
        for q in percentiles:
            name = pname(q)
            row[f"{name}_ratio"] = cell[f"{name}_ms"] / base[f"{name}_ms"]
        overhead.append(row)
    return {
        "card": "X15",
        "hypothesis": config["hypothesis"],
        "filed_under": config["filed_under"],
        "samples": config["samples"],
        "samples_sha256": sha256_file(samples_path),
        "suite": header["suite"],
        "node": header["node"],
        "tinybench": header["tinybench"],
        "machine": header["machine"],
        "notes": config["notes"],
        "baseline_of": config["baseline_of"],
        "percentile_method": "linear interpolation between closest ranks (numpy default, type 7)",
        "cells": [cells[k] for k in sorted(cells)],
        "population": [
            {
                "store": p["store"],
                "size": p["size"],
                "seconds": p["ms"] / 1000,
                "mean_write_ms": p["ms"] / p["size"],
            }
            for p in sorted(populate, key=lambda p: (p["store"], p["size"]))
        ],
        "overhead": overhead,
        "budget": budget_rows(config, cells),
        "tolerance": config["tolerance"],
    }


def measure(config_path: Path, out: Path) -> None:
    run_node([ENTRY, "--config", str(config_path), "--out", str(out)])


# Card GV2: the guard's latency table (ADR 0073, decision 14). The harness,
# packages/core/bench/guard.ts, serves the seeded workload of the config's
# workload file through `engram serve`'s app on loopback, drives it open-loop
# and writes every sample to the guard samples file; what follows computes
# the table from that file. A cell is (backend, size, rate); each run of a
# cell is one fresh copy of the seeded log. A guard's latency is its
# response's arrival minus its intended send time, never minus its actual
# send, so a queue is counted. A cell's p50 and p99, overall, per stage and
# for the work alone, are reported only from at least `min_samples` guards
# over at least `min_runs` runs, none overloaded; otherwise the cell says
# insufficient (or overloaded) and carries no percentile at all. Each
# percentile has a hierarchical bootstrap interval: runs drawn with
# replacement, then each drawn run's guards with replacement, the same draw
# for every statistic of the cell, from the config's seed and the cell's
# position. The service level's verdict is given for one cell per backend,
# its stated size and rate, and only on a quiet machine.

GUARD_ENTRY = "packages/core/bench/guard.ts"
GUARD_STAGES = ("resolve", "fetch", "filter", "rank", "record")
GuardKey = tuple[str, int, float]


def read_guard_samples(path: Path) -> dict[str, Any]:
    """The guard samples file's records, by kind; refuses a file whose first line is no header."""
    lines = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line]
    if not lines or lines[0].get("record") != "guard-header":
        raise ValueError(f"{path}: the first line is not the guard harness's header")
    out: dict[str, Any] = {
        "header": lines[0],
        "seed": [],
        "probe": [],
        "run": [],
        "skip": [],
        "part": [],
    }
    for r in lines[1:]:
        kind = str(r.get("record", "")).removeprefix("guard-")
        if kind not in ("seed", "probe", "run", "skip", "part"):
            raise ValueError(f"{path}: a record of unknown kind {r.get('record')!r}")
        out[kind].append(r)
    return out


def check_workload(config: Mapping[str, Any], header: Mapping[str, Any]) -> None:
    """The workload file must hash to the config's sha256, and the samples must name the same."""
    named = config["guard"]["workload"]
    path = Path(str(named["path"]))
    actual = sha256_file(path if path.is_absolute() else REPO / path)
    if actual != named["sha256"]:
        raise ValueError(
            f"the workload file's sha256 is {actual}, not the config's {named['sha256']}: "
            "a changed workload needs a new measurement (and the config's hash updated)"
        )
    if header["workload_sha256"] != named["sha256"]:
        raise ValueError(
            "the guard samples were measured on another workload than the config names; "
            "rerun the harness (MEASURE=guard)"
        )
    for field in ("protocol", "quiet"):
        if header[field] != config["guard"][field]:
            raise ValueError(
                f"the guard samples were measured under another {field} block than the config's"
            )


def _arrays(runs: Sequence[Mapping[str, Any]]) -> dict[str, list[np.ndarray]]:
    """Per metric, one array per run of its answered guards (status 200), aligned across metrics."""
    out: dict[str, list[np.ndarray]] = {
        k: [] for k in ("latency", "service", "send_lag", "rows", *GUARD_STAGES)
    }
    for run in runs:
        g = run["guards"]
        ok = np.asarray(g["status"]) == 200
        arrived = np.asarray(g["arrived_ms"], dtype=float)[ok]
        intended = np.asarray(g["intended_ms"], dtype=float)[ok]
        sent = np.asarray(g["sent_ms"], dtype=float)[ok]
        out["latency"].append(arrived - intended)
        out["send_lag"].append(sent - intended)
        out["service"].append(np.asarray(g["service_ms"], dtype=float)[ok])
        out["rows"].append(np.asarray(g["rows"], dtype=float)[ok])
        for s in GUARD_STAGES:
            out[s].append(np.asarray(g[f"{s}_ms"], dtype=float)[ok])
    return out


def _quantiles(values: np.ndarray, qs: Sequence[float]) -> list[float]:
    return [float(v) for v in np.percentile(values, list(qs))]


def bootstrap_intervals(
    per_run: Mapping[str, list[np.ndarray]],
    qs: Sequence[float],
    resamples: int,
    level: float,
    rng: np.random.Generator,
) -> dict[str, list[tuple[float, float]]]:
    """Per metric and percentile, the hierarchical bootstrap's percentile interval."""
    metrics = list(per_run)
    n_runs = len(per_run[metrics[0]])
    draws: dict[str, list[list[float]]] = {m: [] for m in metrics}
    for _ in range(resamples):
        picked = rng.integers(0, n_runs, n_runs)
        idx = [
            rng.integers(0, len(per_run[metrics[0]][r]), len(per_run[metrics[0]][r]))
            for r in picked
        ]
        for m in metrics:
            pooled = np.concatenate([per_run[m][r][i] for r, i in zip(picked, idx, strict=True)])
            draws[m].append(_quantiles(pooled, qs))
    alpha = (1 - level) / 2
    out: dict[str, list[tuple[float, float]]] = {}
    for m in metrics:
        table = np.asarray(draws[m])
        out[m] = [
            (
                float(np.percentile(table[:, j], 100 * alpha)),
                float(np.percentile(table[:, j], 100 * (1 - alpha))),
            )
            for j in range(len(qs))
        ]
    return out


def _gc(runs: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    pauses = [p for r in runs for p in r["gc"]["pauses"]]
    durations = [float(p[1]) for p in pauses]
    overlapped = 0
    answered = 0
    for r in runs:
        g = r["guards"]
        windows = [(float(p[0]), float(p[0]) + float(p[1])) for p in r["gc"]["pauses"]]
        for t0, t1, status in zip(g["intended_ms"], g["arrived_ms"], g["status"], strict=True):
            if status != 200:
                continue
            answered += 1
            if any(a < t1 and b > t0 for a, b in windows):
                overlapped += 1
    return {
        "pauses": len(pauses),
        "total_ms": sum(durations),
        "max_ms": max(durations, default=0.0),
        "guards_overlapping_a_pause": overlapped,
        "share_overlapping_a_pause": overlapped / answered if answered else 0.0,
    }


def guard_cell(
    config: Mapping[str, Any], key: GuardKey, runs: Sequence[Mapping[str, Any]], position: int
) -> dict[str, Any]:
    g = config["guard"]
    protocol = g["protocol"]
    level = g["level"]
    backend, size, rate = key
    overloaded = any(r["status"] == "overloaded" for r in runs)
    quiet = all(bool(r["quiet"]["ok"]) for r in runs)
    per_run = _arrays(runs)
    n = int(sum(len(a) for a in per_run["latency"]))
    cell: dict[str, Any] = {
        "backend": backend,
        "size": size,
        "rate": rate,
        "runs": len(runs),
        "n": n,
        "writes": sum(len(r["writes"]["status"]) for r in runs),
        "write_errors": sum(sum(1 for s in r["writes"]["status"] if s != 200) for r in runs),
        "guard_errors": sum(sum(1 for s in r["guards"]["status"] if s != 200) for r in runs),
        "quiet": quiet,
        "gc": _gc(runs),
        "returned_mean": (
            float(np.mean(np.concatenate([np.asarray(r["guards"]["returned"]) for r in runs])))
            if n
            else None
        ),
    }
    if overloaded:
        cell["status"] = "overloaded"
        cell["holds_p99"] = False
        cell["overloaded_runs"] = sum(1 for r in runs if r["status"] == "overloaded")
    elif n < int(protocol["min_samples"]) or len(runs) < int(protocol["min_runs"]):
        cell["status"] = "insufficient"
        cell["holds_p99"] = None
    else:
        cell["status"] = "measured"
        qs = (50.0, 99.0)
        boot = protocol["bootstrap"]
        rng = np.random.default_rng([int(boot["seed"]), position])
        metrics = {m: per_run[m] for m in ("latency", "service", "send_lag", *GUARD_STAGES)}
        intervals = bootstrap_intervals(
            metrics, qs, int(boot["resamples"]), float(boot["level"]), rng
        )

        def block(metric: str) -> dict[str, Any]:
            pooled = np.concatenate(per_run[metric])
            points = _quantiles(pooled, qs)
            out: dict[str, Any] = {}
            for j, q in enumerate(qs):
                name = pname(q)
                out[f"{name}_ms"] = points[j]
                out[f"{name}_interval_ms"] = list(intervals[metric][j])
            return out

        cell["latency"] = block("latency")
        cell["service"] = block("service")
        cell["send_lag"] = block("send_lag")
        cell["stages"] = {s: block(s) for s in GUARD_STAGES}
        cell["rows_mean"] = float(np.mean(np.concatenate(per_run["rows"])))
        cell["holds_p99"] = bool(cell["latency"]["p99_ms"] <= float(level["p99_ms"]))
    judged = size == int(level["items"]) and rate == float(level["guards_per_second"])
    if not judged:
        cell["verdict"] = "no target"
    elif not quiet:
        cell["verdict"] = "not judged: the machine was not quiet"
    elif cell["status"] == "overloaded":
        cell["verdict"] = "missed"
    elif cell["status"] == "insufficient":
        cell["verdict"] = "insufficient"
    else:
        met = cell["latency"]["p99_ms"] <= float(level["p99_ms"]) and cell["latency"][
            "p50_ms"
        ] <= float(level["p50_ms"])
        cell["verdict"] = "met" if met else "missed"
    return cell


def highest_rates(cells: Sequence[Mapping[str, Any]]) -> list[dict[str, Any]]:
    """Per backend and size, the highest rate whose p99 held, and the next rate tried above it."""
    rows = []
    for backend, size in sorted({(c["backend"], c["size"]) for c in cells}):
        mine = sorted(
            (c for c in cells if (c["backend"], c["size"]) == (backend, size)),
            key=lambda c: c["rate"],
        )
        held = [c["rate"] for c in mine if c["holds_p99"] is True]
        best = max(held, default=None)
        above = [c["rate"] for c in mine if best is None or c["rate"] > best]
        rows.append(
            {
                "backend": backend,
                "size": size,
                "guards_per_second": _number(best),
                "next_tried": _number(min(above, default=None)) if best is not None else None,
                **({} if best is not None else {"lowest_tried": _number(min(above, default=None))}),
            }
        )
    return rows


def _number(x: float | None) -> float | int | None:
    """A rate as the config states it: an integer when it is one."""
    if x is None:
        return None
    return int(x) if float(x).is_integer() else float(x)


def _median(values: Sequence[float | None]) -> float | None:
    """The median of the values present; None when none is."""
    kept = [float(v) for v in values if v is not None]
    return float(np.median(np.asarray(kept))) if kept else None


def work_rows(
    config: Mapping[str, Any], probes: Sequence[Mapping[str, Any]]
) -> list[dict[str, Any]]:
    """Per backend and size, the work of one guard alone (the probe): each stage's median and share.

    Medians only: the probe's guards are hundreds, not the 10,000 a p99 needs.
    The capacity is one over the median work (the plane call's own duration),
    as the harness computed it to skip a rate it cannot serve.
    """
    proposed = config["guard"]["stages_ms"]
    rows = []
    for p in sorted(probes, key=lambda p: (p["backend"], p["size"])):
        medians = {s: _median(p[f"{s}_ms"]) or 0.0 for s in GUARD_STAGES}
        total = sum(medians.values())
        service = _median(p["service_ms"])
        rows.append(
            {
                "backend": p["backend"],
                "size": p["size"],
                "calls": p["calls"],
                "quiet": bool(p.get("quiet", {}).get("ok", False)),
                "service_p50_ms": service,
                "route_p50_ms": _median(p.get("route_ms", [])),
                "stage_median_sum_ms": total,
                "rows_median": _median(p["rows"]),
                "statements_median": _median(p["statements"]),
                "capacity_per_second": 1000 / service if service else None,
                "stages": {
                    s: {
                        "p50_ms": medians[s],
                        "share": medians[s] / total if total > 0 else 0.0,
                        "proposed_ms": proposed[s],
                        "proposed_share": proposed[s] / float(config["guard"]["level"]["p99_ms"]),
                        "times_proposed": medians[s] / proposed[s],
                    }
                    for s in GUARD_STAGES
                },
            }
        )
    return rows


def build_guard(config: Mapping[str, Any], path: Path) -> dict[str, Any]:
    records = read_guard_samples(path)
    header = records["header"]
    check_workload(config, header)
    g = config["guard"]
    by_cell: dict[GuardKey, list[Mapping[str, Any]]] = {}
    for r in records["run"]:
        by_cell.setdefault((str(r["backend"]), int(r["size"]), float(r["rate"])), []).append(r)
    cells = [
        guard_cell(config, k, sorted(by_cell[k], key=lambda r: int(r["run"])), i)
        for i, k in enumerate(sorted(by_cell))
    ]
    for c in cells:
        c["rate"] = _number(c["rate"])
    level = dict(g["level"])
    level["judged"] = [
        {"backend": c["backend"], "verdict": c["verdict"]}
        for c in cells
        if c["verdict"] != "no target"
    ]
    return {
        "card": "GV2",
        "workload": g["workload"],
        "samples": g["samples"],
        "samples_sha256": sha256_file(path),
        "level": level,
        "protocol": header["protocol"],
        "quiet": header["quiet"],
        "overrides": header["overrides"],
        "parts": [p["overrides"] for p in records["part"]],
        # What narrowed the protocol itself; a table taken in parts by backend
        # and size is not narrowed, one with fewer runs or guards (a smoke) is.
        "narrowed": sorted(
            {
                k
                for o in [header["overrides"], *(p["overrides"] for p in records["part"])]
                for k in o
                if k not in ("sizes", "backends")
            }
        ),
        "node": header["node"],
        "machine": header["machine"],
        "backends": {
            name: info
            for part in [header, *records["part"]]
            for name, info in part["backends"].items()
        },
        "seeding": [
            {k: s[k] for k in sorted(s) if k != "record"}
            for s in sorted(records["seed"], key=lambda s: (s["backend"], s["size"]))
        ],
        "work": work_rows(config, records["probe"]),
        "cells": cells,
        "skipped": [
            {
                "backend": s["backend"],
                "size": s["size"],
                "rate": _number(s["rate"]),
                "why": s["why"],
            }
            for s in sorted(records["skip"], key=lambda s: (s["backend"], s["size"], s["rate"]))
        ],
        "highest_rate": highest_rates(cells),
        "percentile_method": "linear interpolation between closest ranks (numpy default, type 7)",
        "notes": g["notes"],
    }


def identity(header: Mapping[str, Any], keys: Sequence[str]) -> dict[str, Any]:
    """What must match for two runs to be compared: the machine, Node and tinybench."""
    out = {k: header["machine"][k] for k in keys}
    out["node"] = header["node"]
    out["tinybench"] = header["tinybench"]
    return out


def median_ratios(
    old: Mapping[Key, Mapping[str, Any]], new: Mapping[Key, Mapping[str, Any]]
) -> dict[Key, float]:
    return {
        k: percentile(sorted(new[k]["samples_ms"]), 50)
        / percentile(sorted(old[k]["samples_ms"]), 50)
        for k in sorted(old)
    }


def geometric_means(ratios: Mapping[Key, float]) -> dict[str, float]:
    """Per plane op, the geometric mean of its plane cells' median ratios."""
    by_op: dict[str, list[float]] = {}
    for k, r in ratios.items():
        if k[0] != "sqlite":
            by_op.setdefault(k[3], []).append(r)
    return {op: math.exp(sum(map(math.log, rs)) / len(rs)) for op, rs in sorted(by_op.items())}


def rerun_check(config: Mapping[str, Any], committed: Path, fresh: Path) -> list[str]:
    """The problems of a fresh run against the committed samples; empty when it passes."""
    old_header, _, old = read_samples(committed)
    new_header, _, new = read_samples(fresh)
    keys = config["tolerance"]["machine_keys"]
    a, b = identity(old_header, keys), identity(new_header, keys)
    problems = [
        f"{k} differs ({a[k]!r} committed, {b[k]!r} now): timings are not compared across "
        "machines, Node versions or tinybench versions"
        for k in a
        if a[k] != b[k]
    ]
    if problems:
        return problems
    band = float(config["tolerance"]["median_band"])
    base_band = float(config["tolerance"]["baseline_band"])
    aggregate = float(config["tolerance"]["aggregate_band"])
    old_cells = {key(c): c for c in old}
    new_cells = {key(c): c for c in new}
    if sorted(old_cells) != sorted(new_cells):
        return ["the fresh run's cells differ from the committed ones"]
    ratios = median_ratios(old_cells, new_cells)
    for ck, ratio in ratios.items():
        width = base_band if ck[0] == "sqlite" else band
        verdict = "ok" if 1 / width <= ratio <= width else "OUT"
        print(f"perf-budget: {verdict} {' '.join(map(str, ck))} median ratio {ratio:.3f}")
        if verdict != "ok":
            problems.append(f"{ck}: median moved by {ratio:.3f}, outside 1/{width} to {width}")
        for field in ("queries", "start"):
            if old_cells[ck][field] != new_cells[ck][field]:
                problems.append(
                    f"{ck}: {field} differ: {old_cells[ck][field]} then {new_cells[ck][field]}"
                )
    for op, g in geometric_means(ratios).items():
        verdict = "ok" if g <= aggregate else "OUT"
        print(f"perf-budget: {verdict} {op} geometric mean of median ratios {g:.3f}")
        if verdict != "ok":
            problems.append(
                f"{op}: the geometric mean of its median ratios is {g:.3f}, above {aggregate}"
            )
    return problems


def measure_guard(config_path: Path, out: Path, extra: Sequence[str] = ()) -> None:
    """The guard harness into `out`; `extra` narrows it (the header records it)."""
    run_node([GUARD_ENTRY, "--config", str(config_path), "--out", str(out), *extra])


def guard_rerun_check(config: Mapping[str, Any], committed: Path, fresh: Path) -> list[str]:
    """A fresh guard table against the committed one: each cell measured in both, in its bands."""
    old = build_guard(config, committed)
    new = build_guard(config, fresh)
    keys = config["guard"]["tolerance"]["machine_keys"]
    a = {**{k: old["machine"][k] for k in keys}, "node": old["node"]}
    b = {**{k: new["machine"][k] for k in keys}, "node": new["node"]}
    problems = [
        f"{k} differs ({a[k]!r} committed, {b[k]!r} now): timings are not compared across "
        "machines or Node versions"
        for k in a
        if a[k] != b[k]
    ]
    if problems:
        return problems
    bands = {
        "p50": float(config["guard"]["tolerance"]["median_band"]),
        "p99": float(config["guard"]["tolerance"]["p99_band"]),
    }

    def measured(result: Mapping[str, Any]) -> dict[tuple[str, int, Any], Mapping[str, Any]]:
        return {
            (c["backend"], c["size"], c["rate"]): c
            for c in result["cells"]
            if c["status"] == "measured"
        }

    old_cells, new_cells = measured(old), measured(new)
    shared = sorted(set(old_cells) & set(new_cells))
    if not shared:
        return ["no cell is measured in both the committed and the fresh table"]
    for k in shared:
        for q, width in bands.items():
            ratio = new_cells[k]["latency"][f"{q}_ms"] / old_cells[k]["latency"][f"{q}_ms"]
            verdict = "ok" if 1 / width <= ratio <= width else "OUT"
            print(f"perf-budget: {verdict} guard {' '.join(map(str, k))} {q} ratio {ratio:.3f}")
            if verdict != "ok":
                problems.append(
                    f"guard {k}: {q} moved by {ratio:.3f}, outside 1/{width} to {width}"
                )
    return problems


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--config", type=Path, required=True)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument(
        "--out", type=Path, help="write the result computed from the committed samples"
    )
    mode.add_argument(
        "--measure", action="store_true", help="rerun the suite into the samples file"
    )
    mode.add_argument(
        "--measure-guard",
        action="store_true",
        help="run card GV2's guard harness into the guard samples file (or --guard-samples)",
    )
    mode.add_argument("--rerun", action="store_true", help="the rerun check against the samples")
    mode.add_argument(
        "--rerun-guard", action="store_true", help="the guard table's rerun check (CHECK=guard)"
    )
    parser.add_argument("--fresh", type=Path, help="with --rerun: the fresh samples, kept or read")
    parser.add_argument(
        "--guard-samples",
        type=Path,
        help="the guard samples to write (--measure-guard) or read (--out); default the config's",
    )
    parser.add_argument(
        "--guard-args",
        default="",
        help="with --measure-guard: the harness's overrides, such as '--sizes 1000 --runs 1'",
    )
    parser.add_argument(
        "--guard-only",
        action="store_true",
        help="with --out: write the guard table alone (a smoke run's, never the committed result)",
    )
    args = parser.parse_args(argv)
    config = load_config(args.config)
    samples = REPO / str(config["samples"])
    guard_samples = args.guard_samples or (
        REPO / str(config["guard"]["samples"]) if "guard" in config else None
    )
    if args.measure:
        measure(args.config, samples)
        return 0
    if args.measure_guard:
        if guard_samples is None:
            raise ValueError("the config has no guard block")
        measure_guard(args.config, guard_samples, shlex.split(args.guard_args))
        return 0
    if args.rerun:
        with tempfile.TemporaryDirectory() as tmp:
            fresh = args.fresh or Path(tmp) / "samples.jsonl"
            if not fresh.exists():
                measure(args.config, fresh)
            problems = rerun_check(config, samples, fresh)
        for p in problems:
            print(f"perf-budget: FAIL {p}")
        print(f"perf-budget: rerun check {'failed' if problems else 'passed'}")
        return 1 if problems else 0
    if args.rerun_guard:
        if guard_samples is None or not guard_samples.exists():
            raise ValueError("there is no committed guard table to check against")
        with tempfile.TemporaryDirectory() as tmp:
            fresh = args.fresh or Path(tmp) / "guard-samples.jsonl"
            if not fresh.exists():
                measure_guard(args.config, fresh)
            problems = guard_rerun_check(config, guard_samples, fresh)
        for p in problems:
            print(f"perf-budget: FAIL {p}")
        print(f"perf-budget: guard rerun check {'failed' if problems else 'passed'}")
        return 1 if problems else 0
    present = guard_samples if guard_samples is not None and guard_samples.exists() else None
    if args.guard_only:
        if present is None:
            raise ValueError(f"no guard samples at {guard_samples}")
        write_result(args.out, build_guard(config, present))
        return 0
    write_result(args.out, build(config, samples, present))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
