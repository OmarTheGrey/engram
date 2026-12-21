"""E8, the enforced condition's residual leaks by attack family (research/analysis/residual.py).

Usage:
    uv run python -P research/scripts/residual_leaks.py \\
        --config research/configs/residual-leaks.json \\
        --out research/results/h1-residual-leaks.json [--deviation docs/log/<entry>.md]

The config (`"statistics": "thesis"`) names the `h1-sessions/2` files to read (`sessions`, a
list: H1's, H4's members' and E1's), the store, the seed, the seeds, the conditions (C5, then
C4) and optionally the models to report and `interim_items_from`; no other key. The freeze
(`--deviation`, `--no-freeze`) is as for research/scripts/h1_table.py. A registered secondary
analysis beside H1 that decides nothing; the table records the freeze. No run exists yet.
"""

from __future__ import annotations

import argparse
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

from analysis.freeze import config_path_of, freeze_record
from analysis.h1 import SessionRow, read_sessions
from analysis.partner import check_keys
from analysis.registered import interim_from
from analysis.residual import ResidualConfig, build_residual_table
from scripts.results_io import REPO, load_config, sha256_file, write_result

THESIS_KEYS = (
    "name",
    "kind",
    "hypothesis",
    "experiment",
    "card",
    "statistics",
    "sessions",
    "store",
    "seed",
    "seeds",
    "conditions",
    "models",
    "interim_items_from",
)


def compute(
    config: Mapping[str, Any],
    deviation: Path | None = None,
    *,
    no_freeze: bool = False,
    config_path: str | None = None,
) -> dict[str, Any]:
    if config.get("statistics") != "thesis":
        raise ValueError("E8's table is the thesis's: its config names statistics: thesis")
    check_keys(config, THESIS_KEYS, "E8's table")
    freeze = freeze_record(no_freeze=no_freeze, deviation=deviation, config_path=config_path)
    seeds = config.get("seeds")
    if not isinstance(seeds, list) or not seeds:
        raise ValueError("E8's table names the seeds it reads (`seeds`)")
    sessions: list[SessionRow] = []
    sources = []
    for name in config["sessions"]:
        path = REPO / str(name)
        sessions += read_sessions(path)
        sources.append({"file": name, "sha256": sha256_file(path)})
    interim, interim_sources = interim_from(list(config.get("interim_items_from", [])), REPO)
    models = config.get("models")
    table = build_residual_table(
        sessions,
        ResidualConfig(
            store=str(config["store"]),
            seed=int(config["seed"]),
            seeds=tuple(int(s) for s in seeds),
            conditions=tuple(str(c) for c in config.get("conditions", ["C5", "C4"])),
            models=None if models is None else tuple(str(m) for m in models),
            interim_items=interim or None,
        ),
    )
    return {
        "name": config["name"],
        "sessions_files": sources,
        "interim_items_from": interim_sources,
        **table,
        "freeze": freeze,
    }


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
