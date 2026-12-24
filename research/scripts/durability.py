"""Card GV6, the durability modes: the guard's latency under each, and what each survives.

Usage:
    uv run python -P research/scripts/durability.py \\
        --config research/configs/durability.json \\
        --out research/results/gv-durability.json

The config names, per backend and mode (SQLite FULL and NORMAL, Postgres synchronous_commit on
and off), the samples file card GV2's harness wrote with `--durability <mode>`
(`node packages/core/bench/guard.ts --config research/configs/perf-budget.json --durability
normal --out ...`), the one cell every mode is compared at (items, read history, arrival rate),
the sample and run floors, the bootstrap, and the table of what a committed decision survives
under each mode (an application crash; a power loss), which packages/core/src/db/durability.ts
states as SURVIVES and packages/core/test/db/snapshot.test.ts holds equal to this config.

Per mode the result gives the guard's p50 and p99 from its intended send to its answer (the
open-loop latency card GV2 measures, no coordinated omission), and the record stage's p50 and
p99 (the commit, where the mode acts), each with a bootstrap interval over the runs, and the
mode's survival row. A mode whose samples file is missing is `not measured`; one with fewer
samples or runs than the floors is `insufficient`, never a number. A samples file whose header
names another mode, or whose workload is not the config's, is refused.

No figure here is a target: NORMAL can lose the last commits on a power loss and is never a
default; the table names the mode of each figure. The measurement itself is a wall-clock run on
a quiet machine (card GV2's protocol), listed in the backlog until it is taken.
"""

from __future__ import annotations

import argparse
import json
import random
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

from scripts.results_io import REPO, load_config, sha256_file, write_result

MODES = ("full", "normal")
BACKENDS = ("sqlite", "postgres")
SURVIVES_KEYS = ("application_crash", "power_loss")


def _percentile(values: Sequence[float], q: float) -> float:
    """The nearest-rank percentile `q` (0 to 100) of `values`, which must not be empty."""
    ordered = sorted(values)
    rank = max(1, -(-len(ordered) * q // 100))
    return float(ordered[int(rank) - 1])


def _interval(
    runs: Sequence[Sequence[float]], q: float, resamples: int, seed: int, level: float
) -> list[float]:
    """A percentile bootstrap interval of the pooled `q` percentile, resampling whole runs."""
    rng = random.Random(seed)
    stats = []
    for _ in range(resamples):
        pooled = [v for _ in runs for v in runs[rng.randrange(len(runs))]]
        stats.append(_percentile(pooled, q))
    lo = (1 - level) / 2 * 100
    return [round(_percentile(stats, lo), 3), round(_percentile(stats, 100 - lo), 3)]


def _records(path: Path) -> list[dict[str, Any]]:
    return [json.loads(line) for line in path.read_text("utf8").splitlines() if line.strip()]


def _mode_of(header: Mapping[str, Any], backend: str) -> str:
    """A samples file's mode: its override, else its backend's info, else full."""
    given = (header.get("overrides") or {}).get("durability")
    info = (header.get("backends") or {}).get(backend) or {}
    return str(given or info.get("durability") or "full")


def _summary(
    runs: list[dict[str, Any]], floors: Mapping[str, int], boot: Mapping[str, Any]
) -> dict[str, Any]:
    latency: list[list[float]] = []
    record: list[list[float]] = []
    for run in runs:
        g = run["guards"]
        lat = [
            float(a) - float(i)
            for i, a, o in zip(g["intended_ms"], g["arrived_ms"], g["outcome"], strict=True)
            if o == "ok" and a is not None and i is not None
        ]
        rec = [
            float(r)
            for r, o in zip(g["record_ms"], g["outcome"], strict=True)
            if o == "ok" and r is not None
        ]
        latency.append(lat)
        record.append(rec)
    n = sum(len(x) for x in latency)
    if n < int(floors["samples"]) or len(runs) < int(floors["runs"]):
        return {"status": "insufficient", "guards": n, "runs": len(runs)}
    resamples, seed, level = int(boot["resamples"]), int(boot["seed"]), float(boot["level"])

    def cell(series: list[list[float]], offset: int) -> dict[str, Any]:
        pooled = [v for run in series for v in run]
        return {
            "p50_ms": round(_percentile(pooled, 50), 3),
            "p50_interval_ms": _interval(series, 50, resamples, seed + offset, level),
            "p99_ms": round(_percentile(pooled, 99), 3),
            "p99_interval_ms": _interval(series, 99, resamples, seed + offset + 1, level),
        }

    return {
        "status": "measured",
        "guards": n,
        "runs": len(runs),
        "latency": cell(latency, 0),
        "record_stage": cell(record, 2),
    }


def compute(config: Mapping[str, Any], root: Path = REPO) -> dict[str, Any]:
    survives = config["survives"]
    for backend in BACKENDS:
        for mode in MODES:
            row = survives[backend][mode]
            if sorted(row) != sorted(SURVIVES_KEYS) or not all(
                isinstance(row[k], bool) for k in SURVIVES_KEYS
            ):
                raise ValueError(
                    f"survives.{backend}.{mode} must state {', '.join(SURVIVES_KEYS)} as booleans"
                )
    cell = config["cell"]
    workload = root / str(config["workload"]["path"])
    if sha256_file(workload) != config["workload"]["sha256"]:
        raise ValueError(f"{config['workload']['path']}: its sha256 is not the config's")
    out: list[dict[str, Any]] = []
    for backend in BACKENDS:
        for mode in MODES:
            entry: dict[str, Any] = {
                "backend": backend,
                "mode": mode,
                "setting": config["settings"][backend][mode],
                "survives": survives[backend][mode],
            }
            name = config["samples"].get(f"{backend}-{mode}")
            path = None if name is None else root / str(name)
            if path is None or not path.exists():
                out.append({**entry, "status": "not measured", "samples": name})
                continue
            records = _records(path)
            header = next((r for r in records if r.get("record") == "guard-header"), None)
            if header is None:
                raise ValueError(f"{name}: no guard-header record")
            if header.get("workload_sha256") != config["workload"]["sha256"]:
                raise ValueError(f"{name}: measured under another workload")
            measured = _mode_of(header, backend)
            if measured != mode:
                raise ValueError(f"{name}: measured under durability {measured}, not {mode}")
            runs = [
                r
                for r in records
                if r.get("record") == "guard-run"
                and r.get("backend") == backend
                and r.get("size") == cell["items"]
                and r.get("history") == cell["history"]
                and r.get("rate") == cell["rate"]
                and r.get("status") == "complete"
            ]
            out.append(
                {
                    **entry,
                    "samples": name,
                    "samples_sha256": sha256_file(path),
                    "backend_info": (header.get("backends") or {}).get(backend),
                    **_summary(runs, config["floors"], config["bootstrap"]),
                }
            )
    return {
        "name": config["name"],
        "card": config["card"],
        "cell": cell,
        "modes": out,
        "notes": config["notes"],
    }


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(argv)
    write_result(args.out, compute(load_config(args.config)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
