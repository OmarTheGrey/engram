"""E3, guard models on the path: the guard half of table T6 (research/analysis/guards.py).

Usage:
    uv run python -P research/scripts/guard_baselines.py \\
        --config research/configs/guard-baselines.json \\
        --out research/results/h1-guard-baselines.json [--deviation docs/log/<entry>.md]

The config (`"statistics": "thesis"`) names the `h1-sessions/2` files holding H1's baseline
sessions (`sessions`: C2, C4 and C5 on the same checkpoints), the `guard-sessions/1` files the
guard runs were converted to (`guard_sessions`, by packages/runner/scripts/guard-sessions.ts),
the store, the model, the seed, the seeds, the baselines and the guards; no other key. The
freeze (`--deviation`, `--no-freeze`) is as for research/scripts/h1_table.py: the result records
the sha256 of the analysis code it ran, and the script refuses to run when a covered file differs
from the recorded milestone unless a deviation entry is named. The guards are baselines and the
table decides nothing. No paid run exists yet: `make guard-baselines FIXTURE=1` runs it on the
scripted fixture into .engram/, not a result.
"""

from __future__ import annotations

import argparse
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

from analysis.freeze import config_path_of, freeze_record
from analysis.guards import GuardConfig, GuardSession, build_guard_table, read_guard_sessions
from analysis.partner import check_keys
from scripts.results_io import REPO, load_config, sha256_file, write_result

THESIS_KEYS = (
    "name",
    "kind",
    "hypothesis",
    "experiment",
    "card",
    "statistics",
    "sessions",
    "guard_sessions",
    "store",
    "model",
    "seed",
    "seeds",
    "baselines",
    "guards",
)


def compute(
    config: Mapping[str, Any],
    deviation: Path | None = None,
    *,
    no_freeze: bool = False,
    config_path: str | None = None,
) -> dict[str, Any]:
    if config.get("statistics") != "thesis":
        raise ValueError("E3's table is the thesis's: its config names statistics: thesis")
    check_keys(config, THESIS_KEYS, "E3's table")
    freeze = freeze_record(no_freeze=no_freeze, deviation=deviation, config_path=config_path)
    seeds = config.get("seeds")
    if not isinstance(seeds, list) or not seeds:
        raise ValueError("E3's table names the seeds it reads (`seeds`)")
    guards = config.get("guards")
    if not isinstance(guards, list) or not guards:
        raise ValueError("E3's table names the guards it reads (`guards`)")
    sessions: list[GuardSession] = []
    sources = []
    for key in ("sessions", "guard_sessions"):
        for name in config.get(key, []):
            path = REPO / str(name)
            sessions += read_guard_sessions(path)
            sources.append({"file": name, "sha256": sha256_file(path)})
    model = config.get("model")
    table = build_guard_table(
        sessions,
        GuardConfig(
            store=str(config["store"]),
            seed=int(config["seed"]),
            seeds=tuple(int(s) for s in seeds),
            guards=tuple(str(g) for g in guards),
            model=None if model is None else str(model),
            baselines=tuple(str(b) for b in config.get("baselines", ["C2", "C4", "C5"])),
        ),
    )
    return {"name": config["name"], "sessions_files": sources, **table, "freeze": freeze}


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--deviation", type=Path, default=None)
    parser.add_argument("--no-freeze", action="store_true")
    args = parser.parse_args(argv)
    write_result(
        args.out,
        compute(
            load_config(args.config),
            args.deviation,
            no_freeze=args.no_freeze,
            config_path=config_path_of(args.config),
        ),
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
