"""Card GV22: the guard under load, from a soak run's samples, and a capacity model.

Usage:
  uv run python research/scripts/guard_load.py \
    --config research/configs/guard-load.json --out research/results/gv-guard-load.json
  uv run python research/scripts/guard_load.py \
    --config research/configs/guard-load.json --measure [--smoke] [--allow-loaded]

Without --measure it writes the result from the committed samples (the
config's `samples`). With --measure it first runs packages/core/bench/guard-load.ts
into the config's `loaded` folder: only a full run (not --smoke) made without
--allow-loaded, quiet at every rate under card GV2's limits, whose admission
check holds is a result, and only then are its samples copied to the config's
`samples` and the result written to research/results; any other run's table
goes to the `loaded` folder, marked not a result. Either way the script exits
1 when the admission check does not hold: it fails (a violation), or it is not
measured at a rate where more than the config's `max_errored_share` of the
guards got no answer, or none was decided.

Per rate the result gives the decided guards' p50, p99 and p99.9 (numpy's
linear percentile) with seeded bootstrap intervals, the share cut by deadline
(decided guards cut short and guards cut at the lock), the share refused by
admission (overloaded and rate), and the admission check: every item an answer
under load returned must be one the same call admits unloaded (a guard over
the answer's own ids, run alone after the rate's run). The capacity model:
bytes and events appended per decided guard, the events and disk a month at a
stated rate, and the cost per million decisions at a stated core-hour price
beside a guard model's listed price per million calls at a stated token
count. No model is called.
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

import numpy as np

from scripts.guard_surfaces import quiet_limits
from scripts.results_io import REPO, load_config, sha256_file, write_result

BENCH = "packages/core/bench/guard-load.ts"
OVERLOADED = "engram/guard/overloaded"
RATE = "engram/guard/rate"
DEADLINE = "engram/guard/deadline"
SECONDS_PER_DAY = 86_400


def percentile(values: Sequence[float], q: float) -> float:
    """The q-th percentile (0 to 100), linear between closest ranks (numpy's default)."""
    return float(np.percentile(np.asarray(values, dtype=float), q))


def interval(
    values: Sequence[float], q: float, *, resamples: int, seed: int, level: float
) -> tuple[float | None, float | None]:
    """A seeded percentile bootstrap interval of the q-th percentile; (None, None) for none."""
    if len(values) == 0:
        return (None, None)
    data = np.asarray(values, dtype=float)
    rng = np.random.default_rng(seed)
    # One resample at a time: a full run's rate holds some 86,000 guards.
    stats = [
        np.percentile(data[rng.integers(0, len(data), size=len(data))], q) for _ in range(resamples)
    ]
    tail = (1 - level) / 2 * 100
    return (float(np.percentile(stats, tail)), float(np.percentile(stats, 100 - tail)))


def admission_violations(answers: Sequence[Mapping[str, Any]]) -> tuple[int, list[dict[str, str]]]:
    """Every item an answer under load returned that its unloaded replay did not admit."""
    examples: list[dict[str, str]] = []
    count = 0
    for a in answers:
        admitted = set(a["admitted"])
        for item in a["returned"]:
            if item not in admitted:
                count += 1
                if len(examples) < 20:
                    examples.append({"asker": str(a["asker"]), "item": str(item)})
    return count, examples


def _quantile(values: list[float], q: float, boot: Mapping[str, Any]) -> dict[str, Any]:
    if not values:
        return {"value": None, "low": None, "high": None, "n": 0}
    lo, hi = interval(
        values,
        q,
        resamples=int(boot["resamples"]),
        seed=int(boot["seed"]),
        level=float(boot["level"]),
    )
    return {"value": percentile(values, q), "low": lo, "high": hi, "n": len(values)}


def rate_row(
    record: Mapping[str, Any], *, resamples: int, seed: int, level: float
) -> dict[str, Any]:
    """One rate's figures from its record (see the module docstring)."""
    g = record["guards"]
    n = len(g["status"])
    answered = sum(1 for s in g["status"] if s == 200)
    decided_latency = [
        float(lat)
        for lat, d in zip(g["latency_ms"], g["decided"], strict=True)
        if d and lat is not None
    ]
    boot = {"resamples": resamples, "seed": seed, "level": level}
    overloaded = sum(1 for r in g["rule"] if r == OVERLOADED)
    rate = sum(1 for r in g["rule"] if r == RATE)
    at_lock = sum(
        1 for r, d in zip(g["rule"], g["decided"], strict=True) if r == DEADLINE and not d
    )
    decided_cut = sum(1 for d, c in zip(g["decided"], g["complete"], strict=True) if d and not c)
    share = (lambda k: k / n) if n > 0 else (lambda k: 0.0)
    return {
        "rate": record["rate"],
        "seconds": record["seconds"],
        "guards": n,
        "answered": answered,
        "errored": n - answered,
        "decided": sum(1 for d in g["decided"] if d),
        "p50_ms": _quantile(decided_latency, 50, boot),
        "p99_ms": _quantile(decided_latency, 99, boot),
        "p999_ms": _quantile(decided_latency, 99.9, boot),
        "refused_by_admission": {
            "overloaded": overloaded,
            "rate": rate,
            "share": share(overloaded + rate),
        },
        "cut_by_deadline": {
            "decided_cut": decided_cut,
            "at_lock": at_lock,
            "share": share(decided_cut + at_lock),
        },
    }


def capacity(inputs: Mapping[str, Any], model: Mapping[str, Any]) -> dict[str, Any]:
    """The capacity arithmetic (see the module docstring); prices in US dollars a million tokens."""
    decided = int(inputs["decided"])
    if decided <= 0:
        raise ValueError("no decided guard: nothing to divide the run's work by")
    bytes_per = float(inputs["log_bytes"]) / decided
    events_per = float(inputs["events"]) / decided
    month = int(model["rate_per_second"]) * SECONDS_PER_DAY * int(model["days_per_month"])
    cpu_per = float(inputs["server_cpu_s"]) / decided
    gm = model["guard_model"]
    return {
        "bytes_per_guard": bytes_per,
        "events_per_guard": events_per,
        "guards_per_month": month,
        "events_per_month": events_per * month,
        "disk_bytes_per_month": bytes_per * month,
        "cpu_seconds_per_guard": cpu_per,
        "usd_per_million_decisions": cpu_per * 1_000_000 / 3600 * float(model["core_hour_usd"]),
        "guard_model_usd_per_million_calls": float(gm["input_tokens"]) * float(gm["input_usd"])
        + float(gm["output_tokens"]) * float(gm["output_usd"]),
    }


def guard_model_inputs(config: Mapping[str, Any]) -> dict[str, Any]:
    """The guard model's prices (a million tokens) and token counts, from the files named."""
    gm = config["capacity"]["guard_model"]
    listing_path = REPO / gm["listing"]["file"]
    if sha256_file(listing_path) != gm["listing"]["sha256"]:
        raise ValueError(f"{gm['listing']['file']}: sha256 differs from the config's")
    listing = json.loads(listing_path.read_text(encoding="utf-8"))
    rows = listing["data"] if isinstance(listing, dict) else listing
    found = [r for r in rows if r.get("id") == gm["model"]]
    if len(found) != 1:
        raise ValueError(f"{gm['model']}: not listed once in {gm['listing']['file']}")
    pricing = found[0]["pricing"]
    tokens: Any = json.loads((REPO / gm["tokens"]["file"]).read_text(encoding="utf-8"))
    for key in gm["tokens"]["path"]:
        tokens = tokens[key]
    return {
        "input_tokens": int(tokens["input"]),
        "output_tokens": int(tokens["output"]),
        # Listed per token; the arithmetic takes dollars a million tokens.
        "input_usd": float(pricing["prompt"]) * 1_000_000,
        "output_usd": float(pricing["completion"]) * 1_000_000,
    }


SHAPE = ("size", "history", "rates", "seconds", "admission", "deadline")


def is_result(header: Mapping[str, Any], config: Mapping[str, Any]) -> bool:
    """Whether a run may be a result: its config's full run, made without --allow-loaded."""
    return (
        header.get("smoke") is False
        and header.get("allow_loaded") is False
        and all(header.get(k) == config[k] for k in SHAPE)
    )


def quiet(load: Mapping[str, Any], limits: Mapping[str, Any]) -> bool:
    """Whether a rate's run was quiet: other processes' cores under card GV2's limits."""
    return (
        int(load["seconds"]) > 0
        and float(load["other_mean"]) <= float(limits["other_cores_mean_max"])
        and float(load["other_worst"]) <= float(limits["other_cores_worst_second_max"])
    )


def read_samples(path: Path) -> list[dict[str, Any]]:
    lines = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line]
    if sum(1 for r in lines if r.get("record") == "guard-load-header") != 1:
        raise ValueError(f"{path}: not one header record")
    if not any(r.get("record") == "guard-load-end" for r in lines):
        raise ValueError(f"{path}: no end record, so the run did not finish")
    return lines


def result_of(config: Mapping[str, Any], samples: Path) -> dict[str, Any]:
    """The result from a samples file (see the module docstring)."""
    lines = read_samples(samples)
    header = next(r for r in lines if r["record"] == "guard-load-header")
    boot = config["bootstrap"]
    rates = [
        rate_row(
            r,
            resamples=int(boot["resamples"]),
            seed=int(boot["seed"]),
            level=float(boot["level"]),
        )
        for r in lines
        if r["record"] == "rate"
    ]
    checks = [r for r in lines if r["record"] == "check"]
    violations = 0
    examples: list[dict[str, str]] = []
    answers = 0
    not_comparable = 0
    runs = [r for r in lines if r["record"] == "rate"]
    # An answer that decided nothing (refused, or cut at the lock) returns nothing.
    undecided = sum(
        1
        for r in runs
        for n, d in zip(r["guards"]["returned"], r["guards"]["decided"], strict=True)
        if not d and n > 0
    )
    for c in checks:
        v, e = admission_violations(c["answers"])
        violations += v
        examples.extend(e)
        answers += len(c["answers"]) + int(c["admitted_whole"])
        # The replay stands for the answer's projection only when every event
        # that moved the reach epoch was an allowed write of a new item.
        if int(c["reach_moves"]) != int(c["new_item_writes"]):
            not_comparable += 1
    model = dict(config["capacity"])
    model["guard_model"] = guard_model_inputs(config)
    caps = [
        {"rate": r["rate"], **capacity(r, model)}
        for r in lines
        if r["record"] == "capacity" and int(r["decided"]) > 0
    ]
    # Every rate checked, and something checked: an empty check holds nothing.
    checked = answers > 0 and [c["rate"] for c in checks] == [r["rate"] for r in runs]
    # A rate most of whose guards got no answer says nothing about them, so the
    # check is not measured there, and never holds.
    most = float(config["max_errored_share"])
    unanswered = [
        {"rate": r["rate"], "errored": r["errored"], "guards": r["guards"], "decided": r["decided"]}
        for r in rates
        if r["guards"] == 0 or r["errored"] / r["guards"] > most or r["decided"] == 0
    ]
    verdict = "not measured" if unanswered or not checked else "holds"
    if violations > 0 or undecided > 0 or not_comparable > 0:
        verdict = "fails"
    holds = verdict == "holds"
    limits = quiet_limits(config)
    all_quiet = all(quiet(r["load"], limits) for r in runs)
    full = is_result(header, config) and all_quiet
    return {
        "name": config["name"],
        "card": config["card"],
        "hypothesis": config["hypothesis"],
        "status": config["status"] if full and holds else "not a result",
        "wording": config["wording"],
        "samples_sha256": sha256_file(samples),
        "smoke": header.get("smoke"),
        "allow_loaded": header.get("allow_loaded"),
        "machine": header.get("machine"),
        "size": header.get("size"),
        "history": header.get("history"),
        "seconds": header.get("seconds"),
        "admission": header.get("admission"),
        "deadline": header.get("deadline"),
        "quiet": all_quiet,
        "load_by_rate": [{"rate": r["rate"], **r["load"]} for r in runs],
        "level_guards_per_second": config["level_guards_per_second"],
        "rates": rates,
        "admission_check": {
            "answers": answers,
            "violations": violations,
            "examples": examples[:20],
            "undecided_with_items": undecided,
            "not_comparable_runs": not_comparable,
            "every_rate_checked": checked,
            "max_errored_share": most,
            "unanswered_rates": unanswered,
            "verdict": verdict,
            "holds": holds,
        },
        "capacity": {
            "inputs": {
                "rate_per_second": model["rate_per_second"],
                "days_per_month": model["days_per_month"],
                "core_hour_usd": model["core_hour_usd"],
                "core_hour_source": config["capacity"]["core_hour_source"],
                "guard_model": {
                    "model": config["capacity"]["guard_model"]["model"],
                    **model["guard_model"],
                },
            },
            "by_rate": caps,
        },
        "is_result": full and holds,
        "limits": config["limits"],
    }


def _shown(path: Path) -> str:
    return path.relative_to(REPO).as_posix() if path.is_relative_to(REPO) else str(path)


def measure(config_path: Path, config: Mapping[str, Any], smoke: bool, allow_loaded: bool) -> int:
    """Runs the soak, then writes a result into research/results only from a full, clean run."""
    loaded = REPO / config["loaded"]
    loaded.mkdir(parents=True, exist_ok=True)
    samples = loaded / "samples.jsonl"
    args = ["node", BENCH, "--config", str(config_path), "--out", str(samples)]
    if smoke:
        args.append("--smoke")
    if allow_loaded:
        args.append("--allow-loaded")
    subprocess.run(args, cwd=REPO, check=True)
    result = result_of(config, samples)
    check = result["admission_check"]
    violated = not check["holds"]
    if violated:
        print(f"guard-load: the admission check: {check['verdict']}", file=sys.stderr)
    if not result["is_result"]:
        table = loaded / "table.json"
        write_result(table, result)
        print(
            f"guard-load: not a result; the table is in {_shown(table)}"
            " and research/results is unchanged",
            file=sys.stderr,
        )
        return 1 if violated else 0
    target = REPO / config["samples"]
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(samples, target)
    write_result(REPO / config["result"], result_of(config, target))
    print("guard-load: a full run; its samples and result are in research/results", file=sys.stderr)
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").split("\n", 1)[0])
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--out", type=Path)
    parser.add_argument("--measure", action="store_true")
    parser.add_argument("--smoke", action="store_true")
    parser.add_argument("--allow-loaded", action="store_true")
    parser.add_argument("--samples", type=Path, help="a samples file instead of the config's")
    args = parser.parse_args(argv)
    config = load_config(args.config)
    if args.measure:
        return measure(args.config, config, args.smoke, args.allow_loaded)
    if args.out is None:
        parser.error("--out is required without --measure")
    samples = args.samples if args.samples is not None else REPO / config["samples"]
    if not samples.exists():
        print(
            f"guard-load: {_shown(samples)} does not exist: no full run has been committed"
            " (make guard-load on the reference machine; Backlog)",
            file=sys.stderr,
        )
        return 1
    result = result_of(config, samples)
    write_result(args.out, result)
    return 0 if result["admission_check"]["holds"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
