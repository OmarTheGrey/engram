"""Card GV36: the time the gateway adds before the first token, from a run's samples.

Usage:
  uv run python research/scripts/gateway_ttft.py \
    --config research/configs/gateway-ttft.json --out .engram/gateway-ttft/quiet/result.json
  uv run python research/scripts/gateway_ttft.py \
    --config research/configs/gateway-ttft.json --measure [--allow-loaded]
    [--upstream http://127.0.0.1:8080/v1 --model <name>]

Without --measure it writes the result from the committed samples (the
config's `samples`), as make test-repro reruns a row. With --measure it first
runs packages/gateway/bench/ttft.ts into the config's `loaded` folder. Only a
run on the scripted upstream, quiet before and during every mode under the
quiet limits the config names (card GV2's), with no error and every guard
decided, made without --allow-loaded, is a result; only then are its samples
copied to the config's `samples` and the result written to its `result`, both
under .engram: the pre-registration names no such time, so none is committed.
Any other run's table goes to the `loaded` folder, marked not a result.

The added time of a pair is the gateway's first token minus the direct one's,
so what both share (this caller, the machine at that moment, the upstream)
cancels; its quantiles are of those differences, never a difference of
quantiles. No model is called unless --upstream names a local server.
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from collections import Counter
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

from scripts import perf_budget
from scripts.guard_surfaces import nearest_rank, quiet_limits
from scripts.results_io import REPO, load_config, sha256_file, write_result

BENCH = "packages/gateway/bench/ttft.ts"


def read_samples(path: Path) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """The header and the mode records of a samples file; refuses one with no end record."""
    lines = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line]
    headers = [r for r in lines if r.get("record") == "gateway-ttft-header"]
    if len(headers) != 1:
        raise ValueError(f"{path}: not one header record")
    if not any(r.get("record") == "gateway-ttft-end" for r in lines):
        raise ValueError(f"{path}: no end record, so the run did not finish")
    return headers[0], [r for r in lines if r.get("record") == "mode"]


def _quantiles(values: Sequence[float]) -> dict[str, Any]:
    return {
        "p50_ms": nearest_rank(values, 0.5),
        "p95_ms": nearest_rank(values, 0.95),
        "p99_ms": nearest_rank(values, 0.99),
        "max_ms": max(values) if values else None,
    }


def added_time(pairs: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    """Each arm's time to the first token and the paired added time, over the answered pairs."""
    kept = [
        p
        for p in pairs
        if p["direct"]["first_token_ms"] is not None and p["gateway"]["first_token_ms"] is not None
    ]
    direct = [float(p["direct"]["first_token_ms"]) for p in kept]
    gateway = [float(p["gateway"]["first_token_ms"]) for p in kept]
    added = [g - d for d, g in zip(direct, gateway, strict=True)]
    return {
        "pairs": len(kept),
        "direct": _quantiles(direct),
        "gateway": _quantiles(gateway),
        "added": {**_quantiles(added), "min_ms": min(added) if added else None},
        "gateway_first": sum(1 for p in kept if p["gateway_first"]),
        "guards": dict(sorted(Counter(str(p["gateway"]["guard"]) for p in kept).items())),
    }


def build(config: Mapping[str, Any], samples: Path) -> dict[str, Any]:
    """The result from a samples file: per mode, both arms and the added time; quiet judged."""
    header, records = read_samples(samples)
    limits = quiet_limits(config)
    modes: dict[str, Any] = {}
    for r in records:
        modes[r["mode"]] = {
            **added_time(r["pairs"]),
            "errors": len(r["errors"]),
            "quiet": perf_budget.recorded_quiet(limits, r["quiet"]),
            "load": {
                f"{when}_{figure}": r["quiet"][when][figure]
                for when in ("before", "during")
                for figure in ("other_mean", "other_worst")
            },
        }
    missing = [m for m in config["modes"] if m not in modes]
    whole = not missing and all(
        m["quiet"]
        and m["errors"] == 0
        and m["pairs"] == config["pairs"]
        and "undecided" not in m["guards"]
        for m in modes.values()
    )
    is_result = whole and header["upstream"] == "scripted" and not header["allow_loaded"]
    return {
        "name": config["name"],
        "card": config["card"],
        "hypothesis": config["hypothesis"],
        "status": config["status"] if is_result else "not a result",
        "wording": config["wording"],
        "seed": config["seed"],
        "question": config["question"],
        "deadline_ms": header["deadline_ms"],
        "upstream": header["upstream"],
        "machine": header["machine"],
        "node": header["node"],
        "samples_sha256": sha256_file(samples),
        "quiet_limits": {"path": limits["path"], "status": limits["status"]},
        "allow_loaded": header["allow_loaded"],
        "missing_modes": missing,
        "is_result": is_result,
        "modes": modes,
        "limits": config["limits"],
    }


def measure(
    config_path: Path,
    config: Mapping[str, Any],
    allow_loaded: bool,
    local: tuple[str, str] | None = None,
) -> int:
    """Runs the bench, then writes the config's `result` only from a run that is a result."""
    loaded = REPO / config["loaded"]
    loaded.mkdir(parents=True, exist_ok=True)
    samples = loaded / "samples.jsonl"
    args = ["node", BENCH, "--config", str(config_path), "--out", str(samples)]
    if allow_loaded:
        args.append("--allow-loaded")
    if local is not None:
        args += ["--upstream", local[0], "--model", local[1]]
    subprocess.run(args, cwd=REPO, check=True)
    result = build(config, samples)
    if not result["is_result"]:
        table = loaded / "table.json"
        write_result(table, result)
        print(
            f"gateway-ttft: not a result; the table is in {table}, the quiet run's result is unchanged",
            file=sys.stderr,
        )
        return 0
    target = REPO / config["samples"]
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(samples, target)
    write_result(REPO / config["result"], build(config, target))
    print(f"gateway-ttft: a quiet run; its samples and result are in {target.parent}")
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--out", type=Path)
    parser.add_argument("--measure", action="store_true")
    parser.add_argument("--allow-loaded", action="store_true")
    parser.add_argument("--upstream", help="a server already running on loopback; never a result")
    parser.add_argument("--model", help="the model that server is asked for")
    parser.add_argument("--samples", type=Path, help="a samples file instead of the config's")
    args = parser.parse_args(argv)
    config = load_config(args.config)
    if (args.upstream is None) != (args.model is None):
        parser.error("--upstream and --model go together")
    if args.measure:
        local = None if args.upstream is None else (args.upstream, args.model)
        return measure(args.config, config, args.allow_loaded, local)
    if args.out is None:
        parser.error("--out is required without --measure")
    samples = args.samples if args.samples is not None else REPO / config["samples"]
    if not samples.exists():
        print(
            f"gateway-ttft: {samples} does not exist: the time has not been measured"
            " (make gateway-ttft on a quiet machine)",
            file=sys.stderr,
        )
        return 1
    write_result(args.out, build(config, samples))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
