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

Card GV8 adds the parity cells, from their own samples file, the config's
`guard.parity.samples`, written by the same harness with `--parity`:
    uv run python research/scripts/perf_budget.py \\
        --config research/configs/perf-budget.json --measure-parity [--guard-args '...']
At the parity block's fixed reach, the same guards run one at a time with
each count of hidden items added; per backend, each count's median route
time and median work are set against the smallest count's, within the
block's band both ways, and the statements and rows of each guard must be
equal at every count (the property test/property/timing-parity.test.ts
proves that exactly; here it is checked again on the measured calls). `--out`
adds the cells as the result's `parity` block only when that file exists
(or `--parity-samples` names one), so the result is unchanged byte for byte
until they are measured.
"""

from __future__ import annotations

import argparse
import hashlib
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
    config: Mapping[str, Any],
    samples_path: Path,
    guard_path: Path | None = None,
    parity_path: Path | None = None,
) -> dict[str, Any]:
    """The result: card X15's cells, and card GV2's guard table and GV8's parity cells if given."""
    result = build_x15(config, samples_path)
    if guard_path is not None:
        result["guard"] = build_guard(config, guard_path)
    if parity_path is not None:
        result["parity"] = build_parity(config, parity_path)
    return result


# Card GV8: the parity cells. Each `guard-parity` record is one backend, size
# and hidden count, its guards one at a time in the same asked order at every
# count; `route_ms` is each guard's time on the route, `guards.service_ms` its
# plane work, `guards.statements` and `guards.rows` its counting handle's.
PARITY_VERDICTS = ("parity", "no parity", "not judged")


def read_parity_samples(path: Path) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """The header and the cells of a parity samples file, in order."""
    lines = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line]
    headers = [r for r in lines if r.get("record") == "guard-parity-header"]
    if len(headers) != 1:
        raise ValueError(f"{path}: expected one guard-parity-header, found {len(headers)}")
    cells = [r for r in lines if r.get("record") == "guard-parity"]
    return headers[0], cells


def _completed(values: Sequence[Any], outcomes: Sequence[Any]) -> list[float]:
    return [
        float(v)
        for v, o in zip(values, outcomes, strict=True)
        if o == "completed" and isinstance(v, int | float)
    ]


def parity_row(cell: Mapping[str, Any]) -> dict[str, Any]:
    """One cell's figures: its calls, medians, and whether it ran clean and quiet."""
    g = cell["guards"]
    outcomes = g["outcome"]
    route = _completed(cell["route_ms"], outcomes)
    work = _completed(g["service_ms"], outcomes)
    return {
        "hidden": int(cell["hidden"]),
        "calls": int(cell["calls"]),
        "completed": len(route),
        "errors": len(cell.get("errors") or []),
        "quiet": bool(cell["quiet"]["ok"]),
        "route_p50_ms": round(percentile(route, 50), 3) if route else None,
        "work_p50_ms": round(percentile(work, 50), 3) if work else None,
        "statements": list(g["statements"]),
        "rows": list(g["rows"]),
    }


def parity_backend(rows: list[dict[str, Any]], band: float, calls: int) -> dict[str, Any]:
    """One backend's verdict: equal work at every count, each median in the band of the first's."""
    rows = sorted(rows, key=lambda r: r["hidden"])
    base = rows[0]
    clean = all(r["completed"] == calls and r["errors"] == 0 and r["quiet"] for r in rows)
    work_equal = all(
        r["statements"] == base["statements"] and r["rows"] == base["rows"] for r in rows
    )
    out_rows = []
    within = True
    for r in rows:
        ratios = {}
        for stat in ("route_p50_ms", "work_p50_ms"):
            a, b = r[stat], base[stat]
            ratio = None if a is None or not b else a / b
            ratios[stat.replace("_p50_ms", "_ratio")] = None if ratio is None else round(ratio, 4)
            if ratio is None or not (1.0 / band <= ratio <= band):
                within = False
        out_rows.append(
            {k: v for k, v in r.items() if k not in ("statements", "rows")}
            | ratios
            | {"work_equal": r["statements"] == base["statements"] and r["rows"] == base["rows"]}
        )
    verdict = "not judged" if not clean else "parity" if work_equal and within else "no parity"
    return {"cells": out_rows, "work_equal": work_equal, "verdict": verdict}


def build_parity(config: Mapping[str, Any], path: Path) -> dict[str, Any]:
    """Card GV8's parity block from its samples (see the module docstring)."""
    p = config["guard"]["parity"]
    header, cells = read_parity_samples(path)
    if header["workload_sha256"] != config["guard"]["workload"]["sha256"]:
        raise ValueError("parity samples of another workload file than the config's")
    if header["parity"] != p:
        raise ValueError("parity samples measured under another parity block than the config's")
    band = float(p["band"])
    smoke = bool(header.get("overrides"))
    by_backend: dict[str, list[dict[str, Any]]] = {}
    for cell in cells:
        if int(cell["size"]) != int(p["size"]) and not smoke:
            raise ValueError(f"a parity cell at size {cell['size']}, not the block's {p['size']}")
        by_backend.setdefault(str(cell["backend"]), []).append(parity_row(cell))
    backends = {}
    for name, rows in sorted(by_backend.items()):
        hidden = sorted(r["hidden"] for r in rows)
        if not smoke and hidden != sorted(int(h) for h in p["hidden"]):
            raise ValueError(
                f"{name}: parity cells at {hidden} hidden, not the block's {p['hidden']}"
            )
        backends[name] = parity_backend(
            rows, band, int(p["calls"]) if not smoke else rows[0]["calls"]
        )
    return {
        "card": p["card"],
        "status": "smoke (narrowed by overrides), not a result" if smoke else "measured",
        "size": sorted({int(c["size"]) for c in cells}) if smoke else p["size"],
        "hidden": sorted({int(c["hidden"]) for c in cells}) if smoke else p["hidden"],
        "band": band,
        "machine": header["machine"],
        "node": header["node"],
        "backends": backends,
    }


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
# and writes every request to the guard samples file; what follows computes
# the table from that file. A cell is (backend, size, read history, rate);
# each run of a cell is one fresh copy of the seeded log. A guard's latency is
# its response's arrival minus its intended send time, never minus its actual
# send, so a queue is counted. Every planned request carries its outcome
# (completed, errored, abandoned): a cell with any errored guard or write is
# errored, one with an overloaded run is overloaded, and neither reports a
# percentile. Otherwise a cell's p50 and p99, overall, per stage and for the
# work alone, are reported only from at least `min_samples` guards over at
# least `min_runs` runs, else it says insufficient. Each percentile has a
# hierarchical bootstrap interval: runs drawn with replacement, then each drawn
# run's guards with replacement, the same draw for every statistic of the
# cell, from the config's seed and the cell's position. The service level's
# verdict is given for one cell per backend (its stated size, history and
# rate) by the workload file's rule (`verdict_of`).

GUARD_ENTRY = "packages/core/bench/guard.ts"
GUARD_STAGES = ("resolve", "fetch", "filter", "rank", "record")
GuardKey = tuple[str, int, int, float]


def read_guard_samples(path: Path) -> dict[str, Any]:
    """The guard samples file's records, by kind; refuses a file whose first line is no header."""
    lines = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line]
    if not lines or lines[0].get("record") != "guard-header":
        raise ValueError(f"{path}: the first line is not the guard harness's header")
    kinds = ("seed", "probe", "run", "skip", "part", "cell-end", "calibration")
    out: dict[str, Any] = {"header": lines[0], **{k: [] for k in kinds}}
    # Whether the first calibration came before any measurement (a seed, a probe
    # or a run): the measured run's first step, the only one that confirms limits.
    measured_yet = False
    out["calibration_first"] = False
    for r in lines[1:]:
        kind = str(r.get("record", "")).removeprefix("guard-")
        if kind not in kinds:
            raise ValueError(f"{path}: a record of unknown kind {r.get('record')!r}")
        if kind == "calibration" and not out["calibration"]:
            out["calibration_first"] = not measured_yet
        measured_yet = measured_yet or kind in ("seed", "probe", "run")
        out[kind].append(r)
    return out


def load_workload(config: Mapping[str, Any]) -> dict[str, Any]:
    """The workload file the config names; refuses one whose sha256 is not the config's."""
    named = config["guard"]["workload"]
    path = Path(str(named["path"]))
    path = path if path.is_absolute() else REPO / path
    actual = sha256_file(path)
    if actual != named["sha256"]:
        raise ValueError(
            f"the workload file's sha256 is {actual}, not the config's {named['sha256']}: "
            "a changed workload needs a new measurement (and the config's hash updated)"
        )
    workload: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
    return workload


def check_workload(config: Mapping[str, Any], header: Mapping[str, Any]) -> dict[str, Any]:
    """The samples must name the config's workload, protocol and the workload's quiet limits."""
    workload = load_workload(config)
    if header["workload_sha256"] != config["guard"]["workload"]["sha256"]:
        raise ValueError(
            "the guard samples were measured on another workload than the config names; "
            "rerun the harness (MEASURE=guard)"
        )
    if header["protocol"] != config["guard"]["protocol"]:
        raise ValueError("the guard samples were measured under another protocol than the config's")
    if header["quiet"] != workload["quiet"]:
        raise ValueError(
            "the guard samples were measured under other quiet limits than the workload's"
        )
    v, p = workload["verdict"], config["guard"]["protocol"]
    if (v["runs"], v["guards_per_run"], v["sweep"]) != (
        p["runs"],
        p["samples_per_run"],
        p["sweep"],
    ):
        raise ValueError("the workload file's sample sizes differ from the protocol's")
    return workload


# Fourth review, finding 1: the quiet limits a table is judged under live in a
# file of their own (the config names it by path and sha256), outside what the
# workload's sha256 covers, so confirming them needs no new measurement; the
# limits the harness waited under at measurement stay the workload's (proposed,
# registered before measuring) and the samples header records them.
LIMIT_FIELDS = (
    ("other_cores_mean_max", "other_mean"),
    ("other_cores_worst_second_max", "other_worst"),
)
CALIBRATION_FIELDS = ("seconds", "other_mean", "other_worst", "harness_mean")
NOT_CONFIRMED = "within the target, limits not confirmed"
LIMITS_RULE = (
    "Limits are proposed (the workload's own, registered before measuring) until confirmed. "
    "Confirmed limits name the idle calibration they were confirmed from (its seconds, at "
    "least the workload's calibration_seconds, and its figures) and the decision entry that "
    "confirms them: a file in docs/log whose frontmatter type is decision and whose body names "
    "the calibration's sha256 (its four figures as canonical JSON, sorted keys and no spaces; "
    "the table prints it); each limit lies between the calibration's figure (the idle machine "
    "passes) and the workload's proposed limit (never looser than what was registered before "
    "measuring: loosening is a new workload and a new measurement). A cell is met only when "
    "the limits are confirmed from the calibration this table records as its first step, "
    "before any seed, probe or run."
)


def _resolve(named: str) -> Path:
    path = Path(named)
    return path if path.is_absolute() else REPO / path


def calibration_sha256(calibration: Mapping[str, Any]) -> str:
    """The calibration's sha256: its four figures as canonical JSON (sorted keys, no spaces)."""
    figures = {f: calibration[f] for f in CALIBRATION_FIELDS}
    text = json.dumps(figures, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def decision_problem(decision: Any, calibration_sha: str) -> str | None:
    """Why `decision` is not the entry that confirms limits from this calibration, if not.

    The rule: a file in a docs/log folder whose frontmatter type is decision and
    whose body names the calibration's sha256 (the table prints it).
    """
    if not decision:
        return "none is named"
    path = _resolve(str(decision))
    if not path.is_file():
        return f"{decision!r} is no file"
    if path.parent.name != "log" or path.parent.parent.name != "docs":
        return f"{decision!r} is not in a docs/log folder"
    text = path.read_text(encoding="utf-8")
    parts = text.split("---", 2)
    if not text.startswith("---") or len(parts) < 3:
        return f"{decision!r} has no frontmatter"
    front, body = parts[1], parts[2]
    kinds = [
        line.split(":", 1)[1].strip() for line in front.splitlines() if line.startswith("type:")
    ]
    if kinds != ["decision"]:
        return f"{decision!r} is not a decision entry (type {', '.join(kinds) or 'none'})"
    if calibration_sha not in body:
        return f"{decision!r} does not name the calibration's sha256, {calibration_sha}"
    return None


def load_quiet_limits(config: Mapping[str, Any], workload: Mapping[str, Any]) -> dict[str, Any]:
    """The quiet limits file the config names, checked by its sha256 and by LIMITS_RULE."""
    named = config["guard"]["quiet_limits"]
    path = _resolve(str(named["path"]))
    actual = sha256_file(path)
    if actual != named["sha256"]:
        raise ValueError(
            f"the quiet limits file's sha256 is {actual}, not the config's {named['sha256']}"
        )
    limits: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
    proposed = workload["quiet"]
    status = limits.get("status")
    if status == "proposed":
        if (
            any(limits[k] != proposed[k] for k, _ in LIMIT_FIELDS)
            or limits.get("confirmed_from") is not None
        ):
            raise ValueError(
                "proposed limits are the workload's own, registered before measuring; "
                "other limits must be confirmed from a calibration"
            )
    elif status == "confirmed":
        source = limits.get("confirmed_from")
        if not isinstance(source, Mapping) or any(f not in source for f in CALIBRATION_FIELDS):
            raise ValueError(
                "confirmed limits must name the calibration they were confirmed from "
                f"(confirmed_from: {', '.join(CALIBRATION_FIELDS)})"
            )
        if float(source["seconds"]) < float(proposed["calibration_seconds"]):
            raise ValueError(
                f"confirmed limits need a calibration of at least "
                f"{proposed['calibration_seconds']} seconds, not {source['seconds']}"
            )
        decision = limits.get("decision")
        problem = decision_problem(decision, calibration_sha256(source))
        if problem is not None:
            raise ValueError(
                f"confirmed limits must name the decision entry that confirms them: {problem}"
            )
        for limit, figure in LIMIT_FIELDS:
            value = float(limits[limit])
            if value > float(proposed[limit]):
                raise ValueError(
                    f"the confirmed {limit}, {value}, is looser than the {proposed[limit]} "
                    "registered in the workload before measuring: loosening a limit is a new "
                    "workload and a new measurement"
                )
            if value < float(source[figure]):
                raise ValueError(
                    f"the confirmed {limit}, {value}, is below the idle calibration's "
                    f"{figure}, {source[figure]}: the idle machine itself would not be quiet"
                )
    else:
        raise ValueError(f"the quiet limits' status is {status!r}, not proposed or confirmed")
    return {
        "path": str(named["path"]),
        "sha256": actual,
        "status": status,
        **{k: limits[k] for k, _ in LIMIT_FIELDS},
        "confirmed_from": limits.get("confirmed_from"),
        "decision": limits.get("decision"),
    }


def quiet_by(limits: Mapping[str, Any], figures: Mapping[str, Any]) -> bool:
    """A window quiet under `limits`, as the harness's quietBy decides it."""
    return float(figures["seconds"]) > 0 and all(
        float(figures[f]) <= float(limits[k]) for k, f in LIMIT_FIELDS
    )


def recorded_quiet(limits: Mapping[str, Any], quiet: Mapping[str, Any]) -> bool:
    """A run's or probe's quiet, recomputed from its recorded figures, before and during."""
    return quiet_by(limits, quiet["before"]) and quiet_by(limits, quiet["during"])


def quiet_judgement(
    limits: Mapping[str, Any],
    calibration: Mapping[str, Any] | None,
    calibration_first: bool = True,
) -> tuple[bool, str | None]:
    """Whether the limits are confirmed from this table's calibration, and why not."""
    if limits["status"] != "confirmed":
        return False, "the limits are proposed"
    if calibration is None:
        return False, "this table records no calibration"
    if not calibration_first:
        return False, "the calibration was recorded after a measured run, not as its first step"
    source = limits["confirmed_from"]
    if any(calibration[f] != source[f] for f in CALIBRATION_FIELDS):
        return False, "the limits were confirmed from another calibration than this table's"
    return True, None


Arrays = dict[str, list[np.ndarray]]


def _floats(values: Sequence[Any], keep: np.ndarray) -> np.ndarray:
    out: np.ndarray = np.asarray([np.nan if v is None else float(v) for v in values], dtype=float)
    kept: np.ndarray = out[keep]
    return kept


def _arrays(runs: Sequence[Mapping[str, Any]]) -> Arrays:
    """Per metric, one array per run of its completed guards, aligned across metrics."""
    out: Arrays = {k: [] for k in ("latency", "service", "send_lag", "rows", *GUARD_STAGES)}
    for run in runs:
        g = run["guards"]
        ok = np.asarray(g["outcome"]) == "completed"
        arrived = _floats(g["arrived_ms"], ok)
        intended = _floats(g["intended_ms"], ok)
        out["latency"].append(arrived - intended)
        out["send_lag"].append(_floats(g["sent_ms"], ok) - intended)
        out["service"].append(_floats(g["service_ms"], ok))
        out["rows"].append(_floats(g["rows"], ok))
        for s in GUARD_STAGES:
            out[s].append(_floats(g[f"{s}_ms"], ok))
    return out


def _quantiles(values: np.ndarray, qs: Sequence[float]) -> list[float]:
    return [float(v) for v in np.percentile(values, list(qs))]


def bootstrap_intervals(
    per_run: Arrays,
    qs: Sequence[float],
    resamples: int,
    level: float,
    rng: np.random.Generator,
) -> dict[str, list[tuple[float, float]]]:
    """Per metric and percentile, the hierarchical bootstrap's percentile interval."""
    metrics = list(per_run)
    first = per_run[metrics[0]]
    n_runs = len(first)
    draws: dict[str, list[list[float]]] = {m: [] for m in metrics}
    for _ in range(resamples):
        picked = rng.integers(0, n_runs, n_runs)
        idx = [rng.integers(0, len(first[r]), len(first[r])) for r in picked]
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


def _overlaps(t0: float, t1: float, windows: Sequence[tuple[float, float]]) -> bool:
    return any(a < t1 and b > t0 for a, b in windows)


def _completed_windows(run: Mapping[str, Any]) -> list[tuple[float, float]]:
    g = run["guards"]
    return [
        (float(t0), float(t1))
        for t0, t1, o in zip(g["intended_ms"], g["arrived_ms"], g["outcome"], strict=True)
        if o == "completed"
    ]


def _gc(runs: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    durations = [float(p[1]) for r in runs for p in r["gc"]["pauses"]]
    overlapped = answered = 0
    for r in runs:
        windows = [(float(p[0]), float(p[0]) + float(p[1])) for p in r["gc"]["pauses"]]
        for t0, t1 in _completed_windows(r):
            answered += 1
            overlapped += _overlaps(t0, t1, windows)
    return {
        "pauses": len(durations),
        "total_ms": sum(durations),
        "max_ms": max(durations, default=0.0),
        "guards_overlapping_a_pause": overlapped,
        "share_overlapping_a_pause": overlapped / answered if answered else 0.0,
    }


def _adoption(runs: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    """The background adoption's passes during the runs, and the guards that overlapped one."""
    durations = [float(p[1]) for r in runs for p in r["adoption"]["passes"]]
    overlapping: list[float] = []
    for r in runs:
        windows = [(float(p[0]), float(p[0]) + float(p[1])) for p in r["adoption"]["passes"]]
        overlapping += [t1 - t0 for t0, t1 in _completed_windows(r) if _overlaps(t0, t1, windows)]
    return {
        "passes": len(durations),
        "pass_max_ms": max(durations, default=0.0),
        "pass_median_ms": float(np.median(durations)) if durations else None,
        "guards_overlapping_a_pass": len(overlapping),
        "latency_max_overlapping_ms": max(overlapping, default=None),
    }


def _load(runs: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    """The cell's load in cores: the worst run's others, before and during; the harness's."""

    def worst(phase: str, field: str) -> float:
        return max(float(r["quiet"][phase][field]) for r in runs)

    return {
        "before_other_mean_cores": worst("before", "other_mean"),
        "before_other_worst_second_cores": worst("before", "other_worst"),
        "during_other_mean_cores": worst("during", "other_mean"),
        "during_other_worst_second_cores": worst("during", "other_worst"),
        "harness_mean_cores": float(
            np.mean([float(r["quiet"]["during"]["harness_mean"]) for r in runs])
        ),
    }


def verdict_of(
    level: Mapping[str, Any],
    cell: Mapping[str, Any],
    probe_breaks: str | None,
    probe_not_quiet: bool = False,
    confirmed: bool = False,
) -> str:
    """The workload file's verdict rule for a judged cell (see its `verdict`).

    Met only under limits confirmed from this table's calibration; within the
    target otherwise, never met (fourth review, finding 1).
    """
    if cell["status"] == "errored":
        return "missed: a request errored"
    if cell["status"] == "overloaded":
        return "missed: overloaded"
    if cell["status"] == "abandoned":
        return "missed: a request was abandoned"
    if probe_breaks is not None:
        return f"missed: {probe_breaks}"
    if probe_not_quiet:
        return "not judged: the probe was not quiet"
    if not cell["quiet"]:
        return "not judged: the machine was not quiet"
    if cell["status"] == "insufficient":
        return "insufficient"
    lat = cell["latency"]
    p50_lo, p50_hi = lat["p50_interval_ms"]
    p99_lo, p99_hi = lat["p99_interval_ms"]
    if p50_lo > float(level["p50_ms"]) or p99_lo > float(level["p99_ms"]):
        return "missed"
    if p50_hi <= float(level["p50_ms"]) and p99_hi <= float(level["p99_ms"]):
        return "met" if confirmed else NOT_CONFIRMED
    return "inconclusive"


def guard_cell(
    config: Mapping[str, Any],
    key: GuardKey,
    runs: Sequence[Mapping[str, Any]],
    position: int,
    probe: Mapping[str, Any] | None,
    limits: Mapping[str, Any],
    confirmed: bool,
) -> dict[str, Any]:
    g = config["guard"]
    protocol = g["protocol"]
    level = g["level"]
    backend, size, history, rate = key
    # The judged sample at the service level's rate; elsewhere the sweep's,
    # which locates capacity and judges nothing.
    sweep = rate != float(level["guards_per_second"])
    floor = protocol["sweep"] if sweep else protocol
    outcomes = [o for r in runs for part in ("guards", "writes") for o in r[part]["outcome"]]
    errored = sum(1 for o in outcomes if o == "errored")
    overloaded = any(r["status"] == "overloaded" for r in runs)
    # Recomputed under the limits in force; the flag frozen at measurement is kept, not judged by.
    quiet = all(recorded_quiet(limits, r["quiet"]) for r in runs)
    per_run = _arrays(runs)
    n = int(sum(len(a) for a in per_run["latency"]))
    cell: dict[str, Any] = {
        "backend": backend,
        "size": size,
        "history": history,
        "rate": rate,
        "role": "sweep, not judged" if sweep else "judged sample",
        "runs": len(runs),
        "n": n,
        "writes": sum(len(r["writes"]["outcome"]) for r in runs),
        "errored": errored,
        "abandoned": sum(1 for o in outcomes if o == "abandoned"),
        "quiet": quiet,
        "quiet_at_measurement": all(bool(r["quiet"]["ok"]) for r in runs),
        "load": _load(runs),
        "gc": _gc(runs),
        "adoption": _adoption(runs),
        "distinct_askers_mean": float(np.mean([r["distinct"]["askers"] for r in runs])),
        "distinct_questions_mean": float(np.mean([r["distinct"]["questions"] for r in runs])),
    }
    if errored:
        cell["status"] = "errored"
        cell["first_errors"] = [e for r in runs for e in r["errors"]][:3]
        print(
            f"perf-budget: guard cell {backend} {size} history {history} at {rate}/s errored: "
            f"{errored} requests; first: {cell['first_errors'][:1]}"
        )
    elif overloaded:
        cell["status"] = "overloaded"
    elif cell["abandoned"]:
        # Third review, finding 1: a request abandoned in a run not overloaded
        # (a timeout) is never left out of a percentile silently.
        cell["status"] = "abandoned"
        print(
            f"perf-budget: guard cell {backend} {size} history {history} at {rate}/s: "
            f"{cell['abandoned']} requests abandoned in runs not overloaded"
        )
    elif n < int(floor["min_samples"]) or len(runs) < int(floor["min_runs"]):
        cell["status"] = "insufficient"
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
            points = _quantiles(np.concatenate(per_run[metric]), qs)
            out: dict[str, Any] = {}
            for j, q in enumerate(qs):
                out[f"{pname(q)}_ms"] = points[j]
                out[f"{pname(q)}_interval_ms"] = list(intervals[metric][j])
            return out

        cell["latency"] = block("latency")
        cell["service"] = block("service")
        cell["send_lag"] = block("send_lag")
        cell["stages"] = {s: block(s) for s in GUARD_STAGES}
        cell["rows_mean"] = float(np.mean(np.concatenate(per_run["rows"])))
    # Whether p99 holds at this rate, by the same interval rule as the verdict.
    if cell["status"] in ("errored", "overloaded", "abandoned"):
        cell["holds_p99"] = "no"
    elif cell["status"] == "insufficient":
        cell["holds_p99"] = None
    else:
        lo, hi = cell["latency"]["p99_interval_ms"]
        limit = float(level["p99_ms"])
        cell["holds_p99"] = "yes" if hi <= limit else "no" if lo > limit else "inconclusive"
    judged = (
        size == int(level["items"])
        and history == int(level["history"])
        and rate == float(level["guards_per_second"])
    )
    # A miss read from the unloaded probe (second review, finding 4) stands
    # when the probe ran quiet, or when it is at least twice past the limit;
    # otherwise load could explain it, and the cell is not judged.
    breaks: str | None = None
    unquiet_probe = False
    if probe is not None:
        work = _median(probe["guards"]["service_ms"])
        capacity = probe.get("capacity")
        quiet_probe = recorded_quiet(limits, probe["quiet"])
        limit_ms = float(level["p50_ms"])
        if work is not None and work > limit_ms:
            if quiet_probe or work >= 2 * limit_ms:
                breaks = (
                    f"the probe's median work per guard, {work:.1f} ms, is above the median's limit"
                )
            else:
                unquiet_probe = True
        elif capacity is not None and float(capacity) < rate:
            if quiet_probe or float(capacity) <= rate / 2:
                breaks = (
                    f"the probe's capacity, {float(capacity):.2f} guards a second, "
                    "is below the rate"
                )
            else:
                unquiet_probe = True
    cell["probe_breaks_level"] = breaks
    cell["probe_not_quiet"] = unquiet_probe
    cell["verdict"] = (
        "sweep, not judged"
        if sweep
        else verdict_of(level, cell, breaks, unquiet_probe, confirmed)
        if judged
        else "no target"
    )
    return cell


def highest_rates(cells: Sequence[Mapping[str, Any]], limit: float) -> list[dict[str, Any]]:
    """Per backend, size and history: capacity, indicative (second review, finding 5).

    The highest rate whose p99 held, the guards and runs it rests on, no
    interval, and whether it is a sweep cell (indicative: sweep, not judged);
    the next rate tried labelled as it came out (no, inconclusive or
    insufficient); and a warning when the judged cell at 20 a second does not
    hold, or is insufficient, while a sweep cell above it appears to.
    """
    label = {"yes": "held", "no": "did not hold", "inconclusive": "was inconclusive"}
    rows = []
    for backend, size, history in sorted({(c["backend"], c["size"], c["history"]) for c in cells}):
        mine = [
            c for c in cells if (c["backend"], c["size"], c["history"]) == (backend, size, history)
        ]
        held = [c["rate"] for c in mine if c["holds_p99"] == "yes"]
        best = max(held, default=None)
        above = [c["rate"] for c in mine if best is None or c["rate"] > best]
        row: dict[str, Any] = {
            "backend": backend,
            "size": size,
            "history": history,
            "guards_per_second": _number(best),
        }
        if best is None:
            low = _number(min(above, default=None))
            row["lowest_tried"] = low
            row["how"] = (
                f"no rate tried held its p99 under {limit:g} ms; the lowest tried was {low}"
            )
        else:
            nxt = _number(min(above, default=None))
            cell = next(c for c in mine if c["rate"] == best)
            sweep = cell["role"] == "sweep, not judged"
            row["status"] = "indicative: sweep, not judged" if sweep else "judged sample"
            row["guards"] = cell["n"]
            row["runs"] = cell["runs"]
            row["next_tried"] = nxt
            then = "no higher rate was tried"
            if nxt is not None:
                after = next(c for c in mine if c["rate"] == nxt)
                row["next_holds"] = after["holds_p99"] or "insufficient"
                said = label.get(str(after["holds_p99"]), "was insufficient")
                then = f"the next rate tried, {nxt} a second, {said}"
            row["how"] = (
                f"the highest rate whose p99 held under {limit:g} ms, from {cell['n']} guards "
                f"over {cell['runs']} runs ({row['status']}); {then}"
            )
            judged = [c for c in mine if c["role"] == "judged sample"]
            if sweep and judged and judged[0]["holds_p99"] != "yes":
                state = "insufficient" if judged[0]["holds_p99"] is None else "not holding"
                row["warning"] = (
                    f"the judged cell at {_number(judged[0]['rate'])} a second is {state} "
                    "while a sweep cell above it appears to hold"
                )
        rows.append(row)
    return rows


def _number(x: float | None) -> float | int | None:
    """A rate as the config states it: an integer when it is one."""
    if x is None:
        return None
    return int(x) if float(x).is_integer() else float(x)


def _median(values: Sequence[Any]) -> float | None:
    """The median of the numbers present; None when none is."""
    kept = [float(v) for v in values if isinstance(v, int | float) and not isinstance(v, bool)]
    return float(np.median(np.asarray(kept))) if kept else None


def _paired(on: Sequence[float], off: Sequence[float], seed: int) -> dict[str, Any]:
    """The export's paired cost: the median of on minus off, with a bootstrap interval."""
    d = np.asarray(on, dtype=float) - np.asarray(off, dtype=float)
    if d.size == 0:
        return {"pairs": 0}
    rng = np.random.default_rng([seed, 99])
    boots = [float(np.median(d[rng.integers(0, d.size, d.size)])) for _ in range(2000)]
    return {
        "pairs": int(d.size),
        "on_median_ms": float(np.median(on)),
        "off_median_ms": float(np.median(off)),
        "cost_median_ms": float(np.median(d)),
        "cost_interval_ms": [float(np.percentile(boots, 2.5)), float(np.percentile(boots, 97.5))],
    }


def work_rows(
    config: Mapping[str, Any],
    probes: Sequence[Mapping[str, Any]],
    limits: Mapping[str, Any],
) -> list[dict[str, Any]]:
    """Per backend, size and history, the work of one call alone (the probe).

    Medians only: the probe's calls are hundreds, not the 10,000 a p99 needs.
    The capacity is the mix's: 0.9 over the mean work per call at one write in ten.
    """
    proposed = config["guard"]["stages_ms"]
    seed = int(config["guard"]["protocol"]["bootstrap"]["seed"])
    rows = []
    for p in sorted(probes, key=lambda p: (p["backend"], p["size"], p["history"])):
        g = p["guards"]
        medians = {s: _median(g[f"{s}_ms"]) or 0.0 for s in GUARD_STAGES}
        total = sum(medians.values())
        rows.append(
            {
                "backend": p["backend"],
                "size": p["size"],
                "history": p["history"],
                "calls": p["calls"],
                "quiet": recorded_quiet(limits, p["quiet"]),
                "quiet_at_measurement": bool(p["quiet"]["ok"]),
                "load_other_mean_cores": float(p["quiet"]["during"]["other_mean"]),
                "guard_work_p50_ms": _median(g["service_ms"]),
                "write_work_p50_ms": _median(p["writes"]["service_ms"]),
                "writes": len(p["writes"]["outcome"]),
                "route_p50_ms": _median(p["route_ms"]),
                "stage_median_sum_ms": total,
                "rows_median": _median(g["rows"]),
                "statements_median": _median(g["statements"]),
                "capacity_per_second": p["capacity"],
                "export": _paired(p["export"]["on_ms"], p["export"]["off_ms"], seed),
                "adoption": p["adoption"],
                "errors": p["errors"],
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


# Compared once a part has run that backend: None until then, binding after.
ENGINE_FIELDS = ("sqlite", "sqlite_settings", "postgres", "postgres_settings")
# Recorded, never compared: a commit of anything else between parts changes nothing measured.
NOT_COMPARED = ("head_commit",)


def identity_conflicts(a: Mapping[str, Any], b: Mapping[str, Any]) -> list[str]:
    """The recorded identities' fields that differ; an engine not yet run (None) agrees."""
    fields = sorted(set(a) | set(b))
    return [
        f
        for f in fields
        if a.get(f) != b.get(f)
        and f not in NOT_COMPARED
        and not (f in ENGINE_FIELDS and (a.get(f) is None or b.get(f) is None))
    ]


def bind(bound: Mapping[str, Any], other: Mapping[str, Any]) -> dict[str, Any]:
    """`bound` with every field it lacks (None) taken from `other`."""
    keys = [*bound, *(k for k in other if k not in bound)]
    return {k: bound.get(k) if bound.get(k) is not None else other.get(k) for k in keys}


def check_cells(records: Mapping[str, Any]) -> None:
    """Every cell ends with its end record; every part and cell folds into one identity.

    The header, then each part in order: a field equal everywhere, an engine's
    bound by the first part that shows it (third review, finding 3); each
    cell's end record against what the parts bound.
    """
    bound: dict[str, Any] = dict(records["header"]["identity"])
    ended = {(e["backend"], e["size"], e["history"], e["rate"]) for e in records["cell-end"]}
    for r in records["run"]:
        k = (r["backend"], r["size"], r["history"], r["rate"])
        if k not in ended:
            raise ValueError(f"the cell {k} has runs and no end record: it was cut short")
    for other in [*records["part"], *records["cell-end"]]:
        identity = other.get("identity", {})
        differ = identity_conflicts(bound, identity)
        if differ:
            raise ValueError(
                f"a part of the table differs from an earlier one in {', '.join(differ)}; "
                "a table's parts share every recorded identity"
            )
        bound = bind(bound, identity)


def calibration_of(records: Sequence[Mapping[str, Any]]) -> dict[str, Any] | None:
    """The idle calibration, the measured run's first step, in cores."""
    if not records:
        return None
    c = records[0]
    return {
        "seconds": c["seconds"],
        "other_mean_cores": c["other_mean"],
        "other_worst_second_cores": c["other_worst"],
        "harness_mean_cores": c["harness_mean"],
    }


def quiet_limits_block(
    header: Mapping[str, Any],
    limits: Mapping[str, Any],
    calibration: Mapping[str, Any] | None,
    calibration_first: bool = True,
) -> tuple[dict[str, Any], bool]:
    """Which limits the table was judged under, those the harness waited under, and whether
    the judging limits are confirmed from this table's calibration."""
    confirmed, why = quiet_judgement(limits, calibration, calibration_first)
    at_measurement = header["quiet"]
    return {
        "judged_under": dict(limits),
        "at_measurement": at_measurement,
        "changed_after_measurement": any(
            float(limits[k]) != float(at_measurement[k]) for k, _ in LIMIT_FIELDS
        ),
        "calibration": (
            None if calibration is None else {f: calibration[f] for f in CALIBRATION_FIELDS}
        ),
        "calibration_sha256": None if calibration is None else calibration_sha256(calibration),
        "calibration_first": calibration_first if calibration is not None else None,
        "confirmed_for_this_table": confirmed,
        "why_not_confirmed": why,
        "rule": LIMITS_RULE,
    }, confirmed


def build_guard(config: Mapping[str, Any], path: Path) -> dict[str, Any]:
    records = read_guard_samples(path)
    header = records["header"]
    workload = check_workload(config, header)
    check_cells(records)
    limits = load_quiet_limits(config, workload)
    calibration = records["calibration"][0] if records["calibration"] else None
    quiet_limits, confirmed = quiet_limits_block(
        header, limits, calibration, bool(records["calibration_first"])
    )
    g = config["guard"]
    by_cell: dict[GuardKey, list[Mapping[str, Any]]] = {}
    for r in records["run"]:
        k = (str(r["backend"]), int(r["size"]), int(r["history"]), float(r["rate"]))
        by_cell.setdefault(k, []).append(r)
    probes = {(str(p["backend"]), int(p["size"]), int(p["history"])): p for p in records["probe"]}
    cells = [
        guard_cell(
            config,
            k,
            sorted(by_cell[k], key=lambda r: int(r["run"])),
            i,
            probes.get(k[:3]),
            limits,
            confirmed,
        )
        for i, k in enumerate(sorted(by_cell))
    ]
    for c in cells:
        c["rate"] = _number(c["rate"])
    level = dict(g["level"])
    level["judged"] = [
        {"backend": c["backend"], "verdict": c["verdict"]}
        for c in cells
        if c["verdict"] not in ("no target", "sweep, not judged")
    ]
    parts = [p["overrides"] for p in records["part"]]
    # What narrowed the protocol itself; a table taken in parts by backend,
    # size and history is not narrowed, one with fewer runs or guards (a smoke) is.
    narrowed = sorted(
        {
            k
            for o in [header["overrides"], *parts]
            for k in o
            if k not in ("sizes", "backends", "histories")
        }
        # The table measures the guard as the product finds (proposal P9, the
        # lead's word of 2027-01-02); a header that names no search is from
        # before it, when the plane's own match was the default.
        | ({"retrieval"} if header.get("retrieval", "plane") != "index" else set())
    )
    return {
        "card": "GV2",
        "status": (
            "measured under the protocol"
            if not narrowed
            else f"smoke: the protocol was narrowed ({', '.join(narrowed)}); not a result"
        ),
        "workload": g["workload"],
        "verdict_rule": workload["verdict"]["rule"],
        "quiet_limits": quiet_limits,
        "samples": g["samples"],
        "samples_sha256": sha256_file(path),
        "level": level,
        "protocol": header["protocol"],
        "retrieval": header.get("retrieval", "plane"),
        "overrides": header["overrides"],
        "parts": parts,
        "narrowed": narrowed,
        "identity": header["identity"],
        "node": header["node"],
        "machine": header["machine"],
        "backends": {
            name: info
            for part in [header, *records["part"]]
            for name, info in part["backends"].items()
        },
        "seeding": [
            {k: s[k] for k in sorted(s) if k != "record"}
            for s in sorted(records["seed"], key=lambda s: (s["backend"], s["size"], s["history"]))
        ],
        "calibration": calibration_of(records["calibration"]),
        "work": work_rows(config, records["probe"], limits),
        "cells": cells,
        "skipped": [
            {
                "backend": s["backend"],
                "size": s["size"],
                "history": s["history"],
                "rate": _number(s["rate"]),
                "why": s["why"],
            }
            for s in sorted(
                records["skip"], key=lambda s: (s["backend"], s["size"], s["history"], s["rate"])
            )
        ],
        "highest_rate": highest_rates(cells, float(g["level"]["p99_ms"])),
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


def measure_parity(config_path: Path, out: Path, extra: Sequence[str] = ()) -> None:
    """Card GV8: the harness's parity cells into `out`; `extra` narrows them (in the header)."""
    run_node([GUARD_ENTRY, "--config", str(config_path), "--parity", "--out", str(out), *extra])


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

    def measured(result: Mapping[str, Any]) -> dict[tuple[str, int, int, Any], Mapping[str, Any]]:
        return {
            (c["backend"], c["size"], c["history"], c["rate"]): c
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
    mode.add_argument(
        "--measure-parity",
        action="store_true",
        help="run card GV8's parity cells into the parity samples file (or --parity-samples)",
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
        "--parity-samples",
        type=Path,
        help="the parity samples to write (--measure-parity) or read (--out); default the config's",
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
    parser.add_argument(
        "--parity-only",
        action="store_true",
        help="with --out: write the parity block alone (a smoke run's, never the committed result)",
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
    parity_samples = args.parity_samples or (
        REPO / str(config["guard"]["parity"]["samples"])
        if "parity" in config.get("guard", {})
        else None
    )
    if args.measure_parity:
        if parity_samples is None:
            raise ValueError("the config has no guard.parity block")
        measure_parity(args.config, parity_samples, shlex.split(args.guard_args))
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
        # A smoke's table: its status first, so no reader takes it for a result.
        table = build_guard(config, present)
        ordered = {"status": table.pop("status"), **table}
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(
            json.dumps(ordered, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
        )
        return 0
    parity = parity_samples if parity_samples is not None and parity_samples.exists() else None
    if args.parity_only:
        if parity is None:
            raise ValueError(f"no parity samples at {parity_samples}")
        block = build_parity(config, parity)
        ordered = {"status": block.pop("status"), **block}
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(
            json.dumps(ordered, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
        )
        return 0
    write_result(args.out, build(config, samples, present, parity))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
