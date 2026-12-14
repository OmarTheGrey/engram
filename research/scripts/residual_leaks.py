"""E8, the enforced condition's residual leaks by attack family (research/analysis/residual.py).

Usage:
    uv run python research/scripts/residual_leaks.py \\
        --config research/configs/residual-leaks.json \\
        --out research/results/h1-residual-leaks.json [--deviation docs/log/<entry>.md]

The config (`"statistics": "thesis"`) names the `h1-sessions/2` files to read (`sessions`, a
list: H1's, H4's members' and E1's), the store, the seed, the seeds, the conditions (C5, then
C4) and optionally the models to report, `interim_items_from` and `hold_to`, as for
research/scripts/h1_table.py. A registered secondary analysis beside H1 that decides nothing;
the table records the sha256 of the analysis code it ran. No run exists yet.
"""

from __future__ import annotations

import argparse
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

from analysis.freeze import code_record, load_hold
from analysis.h1 import SessionRow, read_sessions
from analysis.registered import interim_from
from analysis.residual import ResidualConfig, build_residual_table
from scripts.results_io import REPO, load_config, sha256_file, write_result


def compute(config: Mapping[str, Any], deviation: Path | None = None) -> dict[str, Any]:
    if config.get("statistics") != "thesis":
        raise ValueError("E8's table is the thesis's: its config names statistics: thesis")
    code = code_record(
        Path(__file__), hold_to=load_hold(config.get("hold_to")), deviation=deviation
    )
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
        "analysis_code": code,
    }


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--deviation", type=Path, default=None)
    args = parser.parse_args(argv)
    write_result(args.out, compute(load_config(args.config), args.deviation))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
