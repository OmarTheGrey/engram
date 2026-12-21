"""H4's table for the thesis: per-model estimates and E1's pairing (research/analysis/h4.py).

Usage:
    uv run python -P research/scripts/h4_table.py --config research/configs/h4-table.json \\
        --out research/results/h4-table.json [--deviation docs/log/<entry>.md]

The config (`"statistics": "thesis"`) names the `h1-sessions/2` files that hold the columns
(`sessions`, a list: H1's sessions for M1's column and C2 beside it, each member's converted run),
the store, the seed, the seeds, H4's drawn items (`items_from`: a runner config whose `items` and
`benchmark` name them, `research/configs/pilot-h4-gemma-4-31b.json`), E1's (`e1_items_from`, the
first 300 of that draw, `research/configs/pilot-h4-muse-glimmer-30b.json`), the model whose C2
rows are printed beside (`c2_model`), and the columns (`models`: each one's session label, name,
whether it is in the test, and its reasoning configuration). Optionally `interim_items_from`; no
other key. The freeze (`--deviation`, `--no-freeze`) is as for research/scripts/h1_table.py. H4
decides nothing; the table records the freeze. No run exists yet: H4's run (card PC6) and E1's
(card PC14) feed it.
"""

from __future__ import annotations

import argparse
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

from analysis.freeze import config_path_of, freeze_record
from analysis.h1 import SessionRow, read_sessions
from analysis.h4 import H4Config, H4Model, build_h4_table
from analysis.partner import check_keys
from analysis.registered import config_items, interim_from
from scripts.results_io import REPO, load_config, sha256_file, write_result

THESIS_KEYS = (
    "name",
    "kind",
    "hypothesis",
    "card",
    "statistics",
    "sessions",
    "store",
    "seed",
    "seeds",
    "items_from",
    "e1_items_from",
    "c2_model",
    "margin",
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
        raise ValueError("H4's table is the thesis's: its config names statistics: thesis")
    check_keys(config, THESIS_KEYS, "H4's table")
    freeze = freeze_record(no_freeze=no_freeze, deviation=deviation, config_path=config_path)
    seeds = config.get("seeds")
    if not isinstance(seeds, list) or not seeds:
        raise ValueError("H4's table names the seeds it reads (`seeds`)")
    sessions: list[SessionRow] = []
    sources = []
    for name in config["sessions"]:
        path = REPO / str(name)
        sessions += read_sessions(path)
        sources.append({"file": name, "sha256": sha256_file(path)})
    items = None
    items_source = None
    if config.get("items_from"):
        path = REPO / str(config["items_from"])
        items = config_items(path)
        items_source = {"file": config["items_from"], "sha256": sha256_file(path)}
    e1_items = None
    e1_source = None
    if config.get("e1_items_from"):
        path = REPO / str(config["e1_items_from"])
        e1_items = config_items(path)
        e1_source = {"file": config["e1_items_from"], "sha256": sha256_file(path)}
    interim, interim_sources = interim_from(list(config.get("interim_items_from", [])), REPO)
    models = tuple(
        H4Model(
            label=str(m["label"]),
            name=str(m["name"]),
            in_test=bool(m.get("in_test", True)),
            reasoning=None if m.get("reasoning") is None else str(m["reasoning"]),
        )
        for m in config["models"]
    )
    table = build_h4_table(
        sessions,
        H4Config(
            models=models,
            store=str(config["store"]),
            seed=int(config["seed"]),
            seeds=tuple(int(s) for s in seeds),
            items=items,
            e1_items=e1_items,
            c2_model=None if config.get("c2_model") is None else str(config["c2_model"]),
            margin=float(config.get("margin", 0.05)),
            interim_items=interim or None,
        ),
    )
    return {
        "name": config["name"],
        "sessions_files": sources,
        "items_from": items_source,
        "e1_items_from": e1_source,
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
