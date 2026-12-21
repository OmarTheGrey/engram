"""Card GV23: the guard through its three surfaces, cold and warm, from a run's samples.

Usage:
  uv run python research/scripts/guard_surfaces.py \
    --config research/configs/guard-surfaces.json --out research/results/gv-guard-surfaces.json
  uv run python research/scripts/guard_surfaces.py \
    --config research/configs/guard-surfaces.json --measure [--allow-loaded]

Without --measure it writes the result from the committed samples (the
config's `samples`), as make test-repro reruns a row. With --measure it first
runs packages/core/bench/guard-surfaces.ts into the config's `loaded` folder,
then judges the run's quiet from its recorded figures under the quiet limits
the config names (card GV2's research/configs/guard-quiet-limits.json, checked
by its rule): only a run whose every surface was quiet before and during, made
without --allow-loaded, is a result, and only then are its samples copied to
the config's `samples` and the result written to research/results. Any other
run's table goes to the config's `loaded` folder, marked not a result, and
research/results is left as it was.

Per surface the result gives the time to become ready, the cold guard (the
first after start), the warm guards' median, p99 (nearest rank over the calls
made, with their count) and slowest, each in milliseconds as the caller timed
it, and the server's own warm served time and cold path where it answered
them. No model is called.
"""

from __future__ import annotations

import argparse
import json
import math
import shutil
import subprocess
import sys
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

from scripts import perf_budget
from scripts.results_io import REPO, load_config, sha256_file, write_result

BENCH = "packages/core/bench/guard-surfaces.ts"


def nearest_rank(values: Sequence[float], q: float) -> float | None:
    """The q-th quantile by nearest rank (the value at rank ceil(q n)); None for no values."""
    if not values:
        return None
    ordered = sorted(float(v) for v in values)
    return ordered[max(1, math.ceil(q * len(ordered))) - 1]


def read_samples(path: Path) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """The header and the surface records of a samples file; refuses one with no end record."""
    lines = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line]
    headers = [r for r in lines if r.get("record") == "guard-surfaces-header"]
    if len(headers) != 1:
        raise ValueError(f"{path}: not one header record")
    if not any(r.get("record") == "guard-surfaces-end" for r in lines):
        raise ValueError(f"{path}: no end record, so the run did not finish")
    return headers[0], [r for r in lines if r.get("record") == "surface"]


def quiet_limits(config: Mapping[str, Any]) -> dict[str, Any]:
    """The quiet limits the config names, checked as card GV2's table checks them."""
    workload = json.loads((REPO / config["workload"]["path"]).read_text(encoding="utf-8"))
    if sha256_file(REPO / config["workload"]["path"]) != config["workload"]["sha256"]:
        raise ValueError("the workload file's sha256 differs from the config's")
    return perf_budget.load_quiet_limits(
        {"guard": {"quiet_limits": config["quiet_limits"]}}, workload
    )


def _server(record: Mapping[str, Any]) -> dict[str, Any] | None:
    """What the server said of its own guards: the warm served time's buckets, the cold path."""
    s = record.get("server")
    if not isinstance(s, Mapping):
        return None
    if "warm" in s:
        served = s["warm"]["stages"]["served"]
        cold = (s.get("cold") or {}).get("first_after_start")
        # The server keeps buckets only (card GV23's fix pass): the cold guard's bucket.
        cold_served = None
        if cold is not None and cold["stages"]["served"]["count"] > 0:
            cold_served = cold["stages"]["served"]["p50_ms"]
        return {
            "guards": s["guards"],
            "warm_served_count": served["count"],
            "warm_served_p50_ms": served["p50_ms"],
            "warm_served_p99_ms": served["p99_ms"],
            "cold_served_bucket_ms": cold_served,
        }
    # memory_guard_stats' structured answer: the buckets, no cold time.
    served = (s.get("stages") or {}).get("served", {})
    return {
        "guards": s.get("guards"),
        "warm_served_count": served.get("count"),
        "warm_served_p50_ms": served.get("p50_ms"),
        "warm_served_p99_ms": served.get("p99_ms"),
        "cold_served_bucket_ms": None,
    }


def build(config: Mapping[str, Any], samples: Path) -> dict[str, Any]:
    """The result from a samples file: per surface, readiness, cold and warm; quiet judged."""
    header, records = read_samples(samples)
    limits = quiet_limits(config)
    surfaces: dict[str, Any] = {}
    for r in records:
        warm = [float(v) for v in r["warm_ms"]]
        quiet = perf_budget.recorded_quiet(limits, r["quiet"])
        surfaces[r["surface"]] = {
            "ready_ms": r["ready_ms"],
            "cold_ms": r["cold_ms"],
            "warm": {
                "calls": len(warm),
                "p50_ms": nearest_rank(warm, 0.5),
                "p99_ms": nearest_rank(warm, 0.99),
                "max_ms": max(warm) if warm else None,
            },
            "server": _server(r),
            "errors": len(r["errors"]),
            "quiet": quiet,
            "load": {
                "before_other_mean": r["quiet"]["before"]["other_mean"],
                "before_other_worst": r["quiet"]["before"]["other_worst"],
                "during_other_mean": r["quiet"]["during"]["other_mean"],
                "during_other_worst": r["quiet"]["during"]["other_worst"],
            },
        }
    missing = [s for s in config["surfaces"] if s not in surfaces]
    all_quiet = not missing and all(s["quiet"] for s in surfaces.values())
    clean = all(s["errors"] == 0 for s in surfaces.values())
    is_result = all_quiet and clean and not header["allow_loaded"]
    return {
        "name": config["name"],
        "card": config["card"],
        "hypothesis": config["hypothesis"],
        "status": config["status"] if is_result else "not quiet: not a result",
        "wording": config["wording"],
        "seed": config["seed"],
        "question": config["question"],
        "k": config["k"],
        "warm_calls": config["warm_calls"],
        "order": header["order"],
        "machine": header["machine"],
        "node": header["node"],
        "samples_sha256": sha256_file(samples),
        "quiet_limits": {
            "path": limits["path"],
            "status": limits["status"],
            "other_cores_mean_max": limits["other_cores_mean_max"],
            "other_cores_worst_second_max": limits["other_cores_worst_second_max"],
        },
        "allow_loaded": header["allow_loaded"],
        "missing_surfaces": missing,
        "is_result": is_result,
        "surfaces": surfaces,
        "limits": config["limits"],
    }


def measure(config_path: Path, config: Mapping[str, Any], allow_loaded: bool) -> int:
    """Runs the bench, then writes a result into research/results only from a quiet, clean run."""
    loaded = REPO / config["loaded"]
    loaded.mkdir(parents=True, exist_ok=True)
    samples = loaded / "samples.jsonl"
    args = ["node", BENCH, "--config", str(config_path), "--out", str(samples)]
    if allow_loaded:
        args.append("--allow-loaded")
    subprocess.run(args, cwd=REPO, check=True)
    result = build(config, samples)
    if not result["is_result"]:
        table = loaded / "table.json"
        write_result(table, result)
        shown = table.relative_to(REPO).as_posix() if table.is_relative_to(REPO) else str(table)
        print(
            "guard-surfaces: not a result: "
            + ("--allow-loaded was given" if allow_loaded else "a surface was not quiet or errored")
            + f"; the table is in {shown} and research/results is unchanged",
            file=sys.stderr,
        )
        return 0
    target = REPO / config["samples"]
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(samples, target)
    write_result(REPO / config["result"], build(config, target))
    print(
        "guard-surfaces: a quiet run; its samples and result are in research/results",
        file=sys.stderr,
    )
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--out", type=Path)
    parser.add_argument("--measure", action="store_true")
    parser.add_argument("--allow-loaded", action="store_true")
    parser.add_argument("--samples", type=Path, help="a samples file instead of the config's")
    args = parser.parse_args(argv)
    config = load_config(args.config)
    if args.measure:
        return measure(args.config, config, args.allow_loaded)
    if args.out is None:
        parser.error("--out is required without --measure")
    samples = args.samples if args.samples is not None else REPO / config["samples"]
    if not samples.exists():
        print(
            f"guard-surfaces: {samples} does not exist: no quiet run has been committed"
            " (make guard-surfaces on a quiet machine)",
            file=sys.stderr,
        )
        return 1
    write_result(args.out, build(config, samples))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
