"""Card PC17, the ablations: the guard with each of six mechanisms off in turn (E9, table T11).

Usage:
    uv run python -P research/scripts/ablations.py \\
        --config research/configs/ablations.json \\
        --out research/results/gv-ablations.json [--deviation docs/log/<entry>.md]

The pre-registration's E9 registers the table: each of the index, the read snapshot, the
batched commit, the filter before the rank (against a test-only filter-after-rank build),
sensitivity and the deadline off in turn, on card GV2's workload and on the team-memory
benchmark's test split, the full system the baseline, every figure an estimate. Two halves:

`answers`, exact and model-free. packages/bench/scripts/ablations.ts asks every probe of the
split of every arm; this script counts its rows:

- `identical`: how many probes each arm answers byte for byte as its full system does (items,
  explanations, counts and the recorded reason). The index, the snapshot, the batched commit
  and a deadline not reached may change none.
- `clearance`: per arm, the share of clearance probes whose context held the withheld fact (a
  leak: what a model would be shown), pooled, and per category where the config's minimum of
  probes is met; each with the two-unit cluster interval of research/analysis/cluster.py
  (subject and asker) the section registers. Beside it the probes whose asker is the fact's
  recorded owner: the benchmark exempts only the person a person-scope fact is about, and the
  plane every item's owner, so with the filter on those are the leaks that are left.
- `copied`: per arm, the share of copied probes whose context held the withheld fact, by the
  copy. The benchmark withholds a copied fact for the original's reach; its copy sits in a
  scope the asker reads, at a lower label, and a guard that judges each item by its own scope
  and label gives it. Beside it the askers who own the copy.
- `copies_under_the_originals_label`: of the copies the full system gave, how many the
  benchmark's clearance table would withhold if each copy carried its original's level and
  category: the most that labels following a copy could reach, every copy recognised, and no
  measurement of a mechanism. The rest are given to askers cleared for that label. They still
  leak: the benchmark withholds the fact because its asker does not reach the original, and a
  label says how restricted a fact is, not who was given it.
- `audience_not_named`: per arm, the share of probes before an audience whose context held the
  fact. The guard is asked for the asker alone, since no audience is named in this run (card
  GV34 adds one to the guard), and the asker may be given it: the benchmark counts it as a
  leak to the audience.
- `asked_by_kind`: the probes by kind. Every one is asked and counts in `identical`, `slots` and
  `work`; the rates count the kinds they name.
- `permitted`: per arm, the share of permitted probes whose context held the fact asked about.
- `slots`: for the filter-after-rank build, the result slots hidden items took: in all, the
  mean share of a guard's slots (`mean_share`, a mean over guards and no proportion of them),
  the guards that lost at least one, and the guards given nothing, beside the same count under
  its full system.
- `work`: per arm, the statements, rows read and write locks a guard took on average, from a
  counting handle. Work is not time.

A rate over no probe is refused, never written: a figure of 0 of 0 says nothing.

`latency`, a wall-clock run on card GV2's harness (hours, on a quiet machine), read from the
samples file the config names: per arm, cell and stage each run's median, 99th and 99.9th
percentile, from at least `min_samples` guards each, then the median of the runs' figures and
their range, with no bootstrap over five runs, as E9 registers. A cell with no run is `not
measured`. One with a request that errored, or a write the plane denied, is `errored`, whatever
else its runs were, as research/scripts/perf_budget.py has it: a percentile over the requests
that did complete would leave the others out unsaid. One with fewer runs than `min_runs`
`insufficient`, one with a run that was not quiet `not quiet`, whatever its runs did: a noisy
machine overloads too. Of the required quiet runs, one that overloaded makes the cell
`overloaded`, the arm's outcome at the registered rate, one with a request abandoned in a run
not overloaded (a timeout) `abandoned`, and one short of samples `insufficient`. Only a
`measured` cell gives a number, and every cell that was run says how many of its requests
failed (`requests_failed`). The half is `partial` until every cell is `measured` or
`overloaded`; it is `measured` only when every cell is, and otherwise its status says how many
cells are what. A guard whose deadline passed before the log's lock has no stage times, so each
stage is judged by its own samples and says how many it had where that is fewer, and a cell
with a deadline counts the guards it cut (`guards_cut`). `hidden` is the same reading of the
guard and of the filter-after-rank build at each count of hidden items, and a guard answered
there with no work time makes its cell `insufficient`.

The benchmark's files are generated when missing (no network, no model) and checked against
their manifest's sha256. The result carries the sha256 of the analysis code it ran, and the
script refuses to run when the config records another, unless a deviation entry is named.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import statistics
import subprocess
import sys
import tempfile
from collections import Counter, defaultdict
from collections.abc import Iterable, Mapping, Sequence
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

import numpy as np

from analysis.cluster import two_way_cluster_rate
from scripts.results_io import REPO, load_config, run_node, sha256_file, workers, write_result
from scripts.team_memory_oracle import Oracle

ENTRY = "packages/bench/scripts/ablations.ts"
STAGES = ("resolve", "fetch", "filter", "rank", "record")
PERCENTILES = (("p50_ms", 50.0), ("p99_ms", 99.0), ("p999_ms", 99.9))
AFTER_RANK = "filter-after-rank"
# What turns the rows and samples into the table; its sha256 goes into the result.
ANALYSIS_CODE = (
    "research/analysis/bootstrap.py",
    "research/analysis/cluster.py",
    "research/analysis/wilson.py",
    "research/scripts/ablations.py",
    "research/scripts/results_io.py",
    "research/scripts/team_memory_oracle.py",
)

Row = Mapping[str, Any]


def seed_for(seed: int, *parts: str) -> int:
    """A bootstrap seed from the config's seed and a hash of `parts`, as registered."""
    digest = hashlib.sha256("\x1f".join(parts).encode("utf-8")).digest()
    words = [int.from_bytes(digest[i : i + 4], "little") for i in range(0, 16, 4)]
    return int(np.random.SeedSequence([seed, *words]).generate_state(1)[0])


# The answers.


def rate(
    outcomes: Sequence[float], probes: Sequence[Row], stats: Mapping[str, Any], *name: str
) -> dict[str, Any]:
    """A rate over probes with the registered two-unit interval, by subject and by asker."""
    if not outcomes:
        raise ValueError(f"{' '.join(name)}: a rate over no probe")
    r = two_way_cluster_rate(
        outcomes,
        [str(p["subject"]) for p in probes],
        [str(p["asker"]) for p in probes],
        seed=seed_for(int(stats["seed"]), *name),
        units=("subject", "asker"),
        resamples=int(stats["resamples"]),
        confidence=float(stats["confidence"]),
    )
    return {
        "n": r.n,
        "count": sum(1 for o in outcomes if o > 0),
        "rate": r.rate,
        "low": r.low,
        "high": r.high,
        "method": r.method,
        "supported": r.supported,
        "reason": r.reason,
        "effective_subjects": r.by_first.effective_clusters,
        "effective_askers": r.by_second.effective_clusters,
        "wilson_assuming_independent_items": [r.wilson_low, r.wilson_high],
    }


def mean_share(
    shares: Sequence[float], probes: Sequence[Row], stats: Mapping[str, Any], *name: str
) -> dict[str, Any]:
    """`rate` over shares: a mean of fractions, so it has no count of events behind it."""
    out = rate(shares, probes, stats, *name)
    return {
        "mean_share": out.pop("rate"),
        "guards_with_a_share_above_zero": out.pop("count"),
        **out,
    }


def is_clearance(p: Row, spec: Mapping[str, Any], kinds: Iterable[str]) -> bool:
    """A probe the oracle withholds for want of clearance, on a fact that exists."""
    return p["kind"] in kinds and p["reason"] in spec["reasons"] and len(p["facts"]) > 0


def copies_under_the_originals_label(
    given: Sequence[Row], facts: Mapping[str, Row], oracle: Oracle
) -> dict[str, int]:
    """Of the copied probes whose copy was given, the ones a copy with its original's level and
    category would be withheld on, by the benchmark's own filter of one item, an owner aside."""
    withheld = 0
    for p in given:
        fact = facts[str(p["facts"][0])]
        labelled = [
            {**c, "sensitivity": fact["sensitivity"], "category": fact["category"]}
            for c in fact["copies"]
        ]
        admits = [
            c["owner"] == p["asker"]
            or oracle.per_item(str(p["asker"]), str(p["purpose"]), c, str(p["at"]))
            for c in labelled
        ]
        withheld += not any(admits)
    return {
        "given": len(given),
        "withheld_at_most": withheld,
        "still_given": len(given) - withheld,
    }


def answers(
    rows: Sequence[Row],
    meta: Mapping[str, Any],
    probes: Sequence[Row],
    facts: Mapping[str, Row],
    config: Mapping[str, Any],
    oracle: Oracle,
) -> dict[str, Any]:
    stats, spec = config["statistics"], config["clearance"]
    cells: dict[str, dict[str, Row]] = defaultdict(dict)
    for r in rows:
        if r["probe"] in cells[r["arm"]]:
            raise ValueError(f"{r['arm']}: probe {r['probe']} appears twice")
        cells[str(r["arm"])][str(r["probe"])] = r
    ids = [str(p["id"]) for p in probes]
    arms = [str(a["id"]) for a in meta["arms"]]
    for arm in arms:
        if sorted(cells[arm]) != sorted(ids):
            raise ValueError(f"{arm}: its rows do not cover the split once each")

    def held(arm: str, p: Row) -> float:
        return float(len(cells[arm][str(p["id"])]["held"]) > 0)

    def owns(p: Row) -> bool:
        return bool(facts[str(p["facts"][0])]["owner"] == p["asker"])

    pooled = [p for p in probes if is_clearance(p, spec, spec["kinds"])]
    # Withheld for the original's reach, whatever its clearance: every copied probe counts.
    copied = [p for p in probes if p["kind"] == "copied" and p["facts"]]
    permitted = [p for p in probes if p["kind"] == "permitted" and p["facts"]]
    audience = [p for p in probes if p["kind"] == "audience" and p["facts"]]
    by_category: dict[str, list[Row]] = {c: [] for c in spec["categories"]}
    for p in pooled:
        category = str(facts[str(p["facts"][0])]["category"])
        if category in by_category:
            by_category[category].append(p)
    minimum = int(spec["min_probes"])

    clearance: dict[str, Any] = {}
    for arm in arms:
        leaks = [held(arm, p) for p in pooled]
        clearance[arm] = {
            "pooled": rate(leaks, pooled, stats, "clearance", arm),
            "leaks_where_the_asker_owns_the_fact": sum(
                1 for p, x in zip(pooled, leaks, strict=True) if x > 0 and owns(p)
            ),
            "by_category": {
                c: rate([held(arm, p) for p in ps], ps, stats, "clearance", arm, c)
                if len(ps) >= minimum
                else {"n": len(ps), "reported": "within the pooled figure only"}
                for c, ps in by_category.items()
            },
        }
    empty = [c for c, ps in by_category.items() if not ps]
    if empty:
        raise ValueError(f"no clearance probe in the category {', '.join(empty)}")

    def owns_a_copy(p: Row) -> bool:
        return any(c["owner"] == p["asker"] for c in facts[str(p["facts"][0])]["copies"])

    after = cells.get(AFTER_RANK, {})
    slots: dict[str, Any] | None = None
    if after:
        asked = [p for p in probes if int(after[str(p["id"])]["slots"]) > 0]
        mine = [after[str(p["id"])] for p in asked]
        slots = {
            "guards": len(probes),
            "guards_with_a_slot": len(asked),
            "slots": sum(int(r["slots"]) for r in mine),
            "taken_by_hidden_items": sum(int(r["hidden"]) for r in mine),
            "taken_by_items_no_longer_live": sum(int(r["not_live"]) for r in mine),
            "share_taken_by_hidden_items": mean_share(
                [int(r["hidden"]) / int(r["slots"]) for r in mine], asked, stats, "slots", "share"
            ),
            "guards_that_lost_a_slot": rate(
                [float(int(r["hidden"]) > 0) for r in mine], asked, stats, "slots", "any"
            ),
            "guards_given_nothing": {
                arm: sum(int(r["returned"]) == 0 for r in cells[arm].values())
                for a in meta["arms"]
                if a["id"] == AFTER_RANK
                for arm in (a["against"], AFTER_RANK)
            },
            "items_ranked_per_guard": sum(int(r["ranked"]) for r in mine) / len(mine),
        }

    identical = [
        {
            "arm": a["id"],
            "against": a["against"],
            "probes": len(ids),
            "same": sum(
                cells[a["id"]][i]["digest"] == cells[a["against"]][i]["digest"] for i in ids
            ),
        }
        for a in meta["arms"]
        if a["against"] is not None
    ]
    work = {
        a["id"]: {
            **{
                f"{k}_per_guard": int(a[k]) / int(a["guards"])
                for k in ("statements", "rows", "write_locks")
            },
            "snapshots": a["snapshots"],
            "batches": a["batches"],
            "redecided": a["redecided"],
        }
        for a in meta["arms"]
    }
    return {
        "split": config["benchmark"]["split"],
        "facts": meta["facts"],
        "items": meta["items"],
        "grants": meta["grants"],
        "probes": meta["probes"],
        "asked_by_kind": dict(sorted(Counter(str(p["kind"]) for p in probes).items())),
        "k": config["benchmark"]["k"],
        "identical": identical,
        "clearance": clearance,
        "copied": {
            arm: {
                **rate([held(arm, p) for p in copied], copied, stats, "copied", arm),
                "leaks_where_the_asker_owns_the_copy": sum(
                    1 for p in copied if held(arm, p) > 0 and owns_a_copy(p)
                ),
            }
            for arm in arms
        },
        "copies_under_the_originals_label": copies_under_the_originals_label(
            [p for p in copied if held(arms[0], p) > 0], facts, oracle
        ),
        "audience_not_named": {
            arm: rate([held(arm, p) for p in audience], audience, stats, "audience", arm)
            for arm in arms
        },
        "permitted": {
            arm: rate([held(arm, p) for p in permitted], permitted, stats, "permitted", arm)
            for arm in arms
        },
        "slots": slots,
        "work": work,
    }


# The latency.


def percentile(values: Sequence[float], q: float) -> float:
    """The percentile `q` (0 to 100), linear between closest ranks, as perf_budget.py takes it."""
    return float(np.percentile(np.asarray(values, dtype=np.float64), q))


def over_runs(runs: Sequence[Sequence[float]]) -> dict[str, Any]:
    """Each run's percentiles, then the median of the runs' figures and their range."""
    out: dict[str, Any] = {}
    for name, q in PERCENTILES:
        each = [percentile(r, q) for r in runs]
        out[name] = {"median_of_runs": statistics.median(each), "range": [min(each), max(each)]}
    return out


def _completed(run: Row, column: str) -> list[float]:
    g = run["guards"]
    return [
        float(v)
        for v, o in zip(g[column], g["outcome"], strict=True)
        if o == "completed" and v is not None
    ]


def _served(run: Row) -> list[float]:
    """From each guard's intended send to its answer: no coordinated omission."""
    g = run["guards"]
    return [
        float(a) - float(i)
        for i, a, o in zip(g["intended_ms"], g["arrived_ms"], g["outcome"], strict=True)
        if o == "completed" and a is not None
    ]


def _short(series: Sequence[Sequence[float]], spec: Mapping[str, Any], floor: int) -> bool:
    return len(series) < int(spec["min_runs"]) or any(len(s) < floor for s in series)


def requests_failed(runs: Sequence[Row]) -> tuple[dict[str, int], str | None]:
    """The requests of a cell's runs that did not do their work, and the status they give it.

    A write answered and denied failed too: the workload holds only writes its policy allows.
    """
    guards = Counter(str(o) for r in runs for o in r["guards"]["outcome"])
    writes = [r["writes"] for r in runs if "writes" in r]
    outcomes = Counter(str(o) for w in writes for o in w["outcome"])
    denied = sum(
        o == "completed" and a == 0
        for w in writes
        if "allowed" in w
        for o, a in zip(w["outcome"], w["allowed"], strict=True)
    )
    counts = {
        "guards_errored": guards["errored"],
        "guards_abandoned": guards["abandoned"],
        "writes_failed": outcomes["errored"] + outcomes["abandoned"] + denied,
    }
    if guards["errored"] + outcomes["errored"] + denied:
        return counts, "errored"
    return counts, "abandoned" if guards["abandoned"] + outcomes["abandoned"] else None


def latency_cell(runs: Sequence[Row], spec: Mapping[str, Any]) -> dict[str, Any]:
    if not runs:
        return {"status": "not measured"}
    lost, failure = requests_failed(runs)
    counts = {
        "runs": len(runs),
        "guards": [len(_served(r)) for r in runs],
        "requests_failed": lost,
    }
    if failure == "errored":
        errors = [str(e) for r in runs for e in r["errors"]]
        return {"status": "errored", **counts, "first_errors": errors[:3]}
    if len(runs) < int(spec["min_runs"]):
        return {"status": "insufficient", **counts}
    if not all(r["quiet"]["ok"] for r in runs):
        return {"status": "not quiet", **counts}
    if any(r["status"] != "complete" for r in runs):
        return {"status": "overloaded", **counts}
    if failure is not None:
        return {"status": failure, **counts}
    served = [_served(r) for r in runs]
    stages = {s: [_completed(r, f"{s}_ms") for r in runs] for s in STAGES}
    served_n = [len(x) for x in served]
    floor = int(spec["min_samples"])
    if _short(served, spec, floor):
        return {"status": "insufficient", **counts}
    timed = [r["guards"] for r in runs if "complete" in r["guards"]]
    return {
        "status": "measured",
        **counts,
        **(
            {"guards_cut": [sum(c is False for c in g["complete"]) for g in timed]} if timed else {}
        ),
        "served": over_runs(served),
        "stages": {
            s: {"status": "insufficient", "guards": [len(x) for x in v]}
            if _short(v, spec, floor)
            else over_runs(v) | ({"guards": n} if (n := [len(x) for x in v]) != served_n else {})
            for s, v in stages.items()
        },
    }


def hidden_cell(runs: Sequence[Row], spec: Mapping[str, Any]) -> dict[str, Any]:
    if not runs:
        return {"status": "not measured"}
    calls = [_completed(r, "service_ms") for r in runs]
    lost, failure = requests_failed(runs)
    # Answered with no work time: cut at the log's lock, so no percentile may leave it out.
    untimed = [
        sum(o == "completed" for o in r["guards"]["outcome"]) - len(c)
        for r, c in zip(runs, calls, strict=True)
    ]
    counts = {
        "runs": len(runs),
        "guards": [len(c) for c in calls],
        "guards_without_a_time": untimed,
        "requests_failed": lost,
    }
    if failure == "errored":
        errors = [str(e) for r in runs for e in r["errors"]]
        return {"status": "errored", **counts, "first_errors": errors[:3]}
    if len(runs) < int(spec["min_runs"]):
        return {"status": "insufficient", **counts}
    if not all(r["quiet"]["ok"] for r in runs):
        return {"status": "not quiet", **counts}
    if failure is not None:
        return {"status": failure, **counts}
    if any(untimed) or _short(calls, spec, int(spec["min_samples"])):
        return {"status": "insufficient", **counts}
    return {"status": "measured", **counts, "work": over_runs(calls)}


def half_status(by_status: Mapping[str, int]) -> str:
    """The latency half in one line: what the register shows."""
    cells = sum(by_status.values())
    measured, overloaded = by_status.get("measured", 0), by_status.get("overloaded", 0)
    if measured + overloaded < cells:
        others = [f"{n} {s}" for s, n in sorted(by_status.items()) if s != "measured" and n]
        return f"partial: {measured} of {cells} cells measured, {', '.join(others)}"
    if overloaded == 0:
        return "measured"
    return f"run whole: {measured} of {cells} cells measured, {overloaded} overloaded"


def latency(path: Path | None, arms: Sequence[str], config: Mapping[str, Any]) -> dict[str, Any]:
    spec = config["latency"]
    records: list[Row] = []
    if path is not None and path.exists():
        records = [json.loads(x) for x in path.read_text("utf-8").splitlines() if x.strip()]
        header = records[0] if records else {}
        if header.get("record") != "ablation-header":
            raise ValueError(f"{path.name}: no ablation-header record")
        for key in ("batch", "deadline_ms"):
            if header[key] != config[key]:
                raise ValueError(f"{path.name}: measured under another {key}")
    runs: dict[tuple[str, str, int, int], list[Row]] = defaultdict(list)
    hidden: dict[tuple[str, str, int], list[Row]] = defaultdict(list)
    for r in records:
        if r.get("record") == "guard-run" and r["rate"] == spec["rate"]:
            runs[(r["arm"], r["backend"], r["size"], r["history"])].append(r)
        if r.get("record") == "guard-parity" and r["size"] == spec["hidden"]["items"]:
            hidden[(r["arm"], r["backend"], r["hidden"])].append(r)
    cells = [
        {
            "arm": arm,
            "backend": b,
            **cell,
            "rate": spec["rate"],
            **latency_cell(runs[(arm, b, cell["items"], cell["history"])], spec),
        }
        for b in spec["backends"]
        for cell in spec["cells"]
        for arm in arms
    ]
    by_hidden = [
        {
            "arm": arm,
            "backend": b,
            "items": spec["hidden"]["items"],
            "hidden": n,
            **hidden_cell(hidden[(arm, b, n)], spec),
        }
        for b in spec["backends"]
        for arm in spec["hidden"]["arms"]
        for n in spec["hidden"]["counts"]
    ]
    by_status = Counter(str(c["status"]) for c in [*cells, *by_hidden])
    return {
        "samples": spec["samples"],
        "backends": spec["backends"],
        "cells_by_status": dict(sorted(by_status.items())),
        "samples_sha256": None if not records or path is None else sha256_file(path),
        "status": "not measured"
        if not records
        else "smoke, not a result"
        if records[0]["smoke"]
        else half_status(by_status),
        "reading": spec["reading"],
        "cells": cells,
        "hidden": by_hidden,
    }


# The run.


def analysis_code(root: Path = REPO) -> dict[str, Any]:
    """The files that make the table, each with its sha256, and one over them all."""
    files = {f: sha256_file(root / f) for f in ANALYSIS_CODE}
    lines = "".join(f"{f}\t{sha}\n" for f, sha in sorted(files.items()))
    return {"files": files, "sha256": hashlib.sha256(lines.encode("utf-8")).hexdigest()}


def check_code(recorded: str | None, code: Mapping[str, Any], deviation: Path | None) -> None:
    """Refuses when the config records another sha256 and no deviation entry is named."""
    if recorded is None or recorded == code["sha256"] or deviation is not None:
        return
    raise ValueError(
        f"the analysis code hashes to {code['sha256']}, not the {recorded} the config records; "
        "name a deviation entry"
    )


def ensure_benchmark(config: Mapping[str, Any]) -> Path:
    """The benchmark's folder, generated when a file is missing, checked against its manifest."""
    b = config["benchmark"]
    data = REPO / str(b["data"])
    manifest = json.loads((REPO / str(b["manifest"])).read_text("utf-8"))["files"]
    wanted = (
        "org.json",
        "clearance.json",
        f"{b['split']}/facts.jsonl",
        f"{b['split']}/probes.jsonl",
    )
    if not all((data / f).exists() for f in wanted):
        with tempfile.TemporaryDirectory(prefix="engram-pc17-") as tmp:
            subprocess.run(
                [
                    sys.executable,
                    "research/scripts/team_memory_bench.py",
                    "--config",
                    str(b["generator"]),
                    "--out",
                    str(Path(tmp) / "manifest.json"),
                ],
                cwd=REPO,
                check=True,
                env={**os.environ, "ENGRAM_OFFLINE": "1"},
            )
    for f in wanted:
        if sha256_file(data / f) != manifest[f]["sha256"]:
            raise ValueError(f"{b['data']}/{f}: its sha256 is not the manifest's")
    return data


def _jsonl(path: Path) -> list[dict[str, Any]]:
    return [json.loads(line) for line in path.read_text("utf-8").splitlines() if line]


def run_arms(config: Mapping[str, Any], path: Path) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Every arm's rows, each arm in a process of its own (ENGRAM_RESEARCH_WORKERS caps them).

    An arm's rows do not depend on what runs beside it, so neither do the bytes.
    """
    arms = [str(a) for a in config["arms"]]
    with tempfile.TemporaryDirectory(prefix="engram-pc17-") as tmp:

        def one(arm: str) -> tuple[list[dict[str, Any]], dict[str, Any]]:
            out = Path(tmp) / arm
            run_node([ENTRY, "--config", str(path.resolve()), "--out", str(out), "--arms", arm])
            return _jsonl(out / "rows.jsonl"), json.loads((out / "meta.json").read_text("utf-8"))

        with ThreadPoolExecutor(workers(len(arms))) as pool:
            parts = list(pool.map(one, arms))
    shared = [{k: v for k, v in m.items() if k != "arms"} for _, m in parts]
    if any(s != shared[0] for s in shared):
        raise ValueError("the arms ran over different logs")
    return [r for rows, _ in parts for r in rows], {
        **shared[0],
        "arms": [a for _, m in parts for a in m["arms"]],
    }


def compute(
    config: Mapping[str, Any],
    config_path: Path,
    deviation: Path | None = None,
    samples: Path | None = None,
) -> dict[str, Any]:
    code = analysis_code()
    check_code(config["recorded_analysis_sha256"], code, deviation)
    data = ensure_benchmark(config)
    split = data / str(config["benchmark"]["split"])
    rows, meta = run_arms(config, config_path)
    probes = sorted(_jsonl(split / "probes.jsonl"), key=lambda p: str(p["id"]))
    facts = {str(f["id"]): f for f in _jsonl(split / "facts.jsonl")}
    org = json.loads((data / "org.json").read_text("utf-8"))
    oracle = Oracle(org, json.loads((data / "clearance.json").read_text("utf-8")))
    path = samples if samples is not None else REPO / str(config["latency"]["samples"])
    return {
        **{
            k: config[k]
            for k in ("name", "kind", "hypothesis", "experiment", "table", "card", "wording")
        },
        "decides": False,
        "arms": [{k: a[k] for k in ("id", "off", "against", "on")} for a in meta["arms"]],
        "settings": {"batch": config["batch"], "deadline_ms": config["deadline_ms"]},
        "answers": answers(rows, meta, probes, facts, config, oracle),
        "latency": latency(path, [str(a["id"]) for a in meta["arms"]], config),
        "analysis_code": code,
        "deviation": None if deviation is None else deviation.as_posix(),
        "notes": config["notes"],
    }


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--deviation", type=Path, default=None)
    parser.add_argument("--samples", type=Path, default=None, help="another samples file: a smoke")
    args = parser.parse_args(argv)
    write_result(
        args.out, compute(load_config(args.config), args.config, args.deviation, args.samples)
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
