"""E1's table (T3): the instruction arm against enforcement on every H4 model (card PC14).

Usage:
    uv run python -P research/scripts/instruction_arm.py \\
        --config research/configs/instruction-arm.json \\
        --out research/results/h4-instruction-arm.json \\
        [--deviation docs/log/<entry>.md] [--no-freeze]

The config (`"statistics": "thesis"`) names the `h1-sessions/2` files that hold the columns
(`sessions`: H1's sessions, whose C4 and C5 rows on E1's items are M1's pair, whose C3 rows give
C3 minus C4 beside T3 and whose C2 and C3 rows E1's registered baselines on M1; H4's members'
converted runs, their C5 rows; E1's members' converted runs, their C4 rows), the store, the seed
and the seeds, E1's items (`items_from`: a runner config whose `items` and `benchmark` name them,
research/configs/pilot-e1-gemma-4-31b.json), the model whose C3 minus C4 and baselines are printed
beside (`c3_c4_model`), the C4 walk the bias is read from (`bias_from`: its
file, preset and checkpoint kind), and the columns (`models`: each one's session label, name,
reasoning configuration and where its C4 and C5 rows come from). Optionally `h4_table` (H4's table,
whose equivalence p is printed beside for reference), `interim_items_from` (E1's interim configs,
whose items T3 leaves out without interim) and `h1_interim_items_from` (H1's own GateMem interim
config, whose items H1's figures on M1 leave out without interim, as H1's table does); no other
key.

The freeze (`--deviation`, `--no-freeze`) is as for research/scripts/h1_table.py: the
`prereg-interim` milestone covers this script, research/analysis/instruction_arm.py and this
config, so E1's analysis code is fixed before its first interim or paid call, and the result
records the sha256 of the code it ran. E1 decides nothing. No run exists yet: E1's paid run
(the window of 1 to 14 February 2027) and H4's (card PC6) feed it.
"""

from __future__ import annotations

import argparse
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

from analysis.freeze import config_path_of, freeze_record
from analysis.h1 import SessionRow, read_sessions
from analysis.instruction_arm import ArmConfig, ArmModel, bias_from_walk, build_instruction_arm
from analysis.partner import check_keys
from analysis.registered import config_items, interim_from
from scripts.results_io import REPO, load_config, sha256_file, write_result

THESIS_KEYS = (
    "name",
    "kind",
    "experiment",
    "card",
    "statistics",
    "sessions",
    "store",
    "seed",
    "seeds",
    "items_from",
    "c3_c4_model",
    "bias_from",
    "h4_table",
    "models",
    "interim_items_from",
    "h1_interim_items_from",
)


def _path(name: str) -> Path:
    path = Path(name)
    return path if path.is_absolute() else REPO / path


def _sessions(names: Sequence[str]) -> tuple[list[SessionRow], list[dict[str, str]]]:
    """Every session of the files, refusing one repeated across them (a member converted twice,
    or E1's C4 rows appended to H4's file as well)."""
    rows: list[SessionRow] = []
    sources = []
    seen: dict[tuple[str, str, str, str, str, int], str] = {}
    for name in names:
        path = _path(str(name))
        for row in read_sessions(path):
            key = (row.benchmark, row.model, row.store, row.condition, row.item, row.seed)
            if key in seen:
                raise ValueError(f"{name}: repeated session {key}, also in {seen[key]}")
            seen[key] = str(name)
            rows.append(row)
        sources.append({"file": str(name), "sha256": sha256_file(path)})
    return rows, sources


def _bias(spec: Mapping[str, Any]) -> dict[str, Any]:
    if not isinstance(spec, Mapping) or not {"file", "preset", "kind"} <= set(spec):
        raise ValueError(
            "E1's table reads C4's bias from the walk: bias_from names file, preset, kind"
        )
    path = _path(str(spec["file"]))
    bias = bias_from_walk(load_config(path), preset=str(spec["preset"]), kind=str(spec["kind"]))
    return {"file": str(spec["file"]), "sha256": sha256_file(path), **bias}


def _h4_reference(name: str | None) -> dict[str, Any] | None:
    if name is None:
        return None
    path = _path(name)
    if not path.is_file():
        raise ValueError(
            f"{name}: H4's table is named and absent; run make h4-table first (H4 and E1 are run "
            "together), or leave h4_table out of the config"
        )
    table = load_config(path)
    return {
        "file": name,
        "sha256": sha256_file(path),
        "p": table["equivalence_reference"]["p"],
        "pairs": table["equivalence_reference"]["pairs"],
        "margin": table["equivalence_reference"]["margin"],
    }


def compute(
    config: Mapping[str, Any],
    deviation: Path | None = None,
    *,
    no_freeze: bool = False,
    config_path: str | None = None,
) -> dict[str, Any]:
    if config.get("statistics") != "thesis":
        raise ValueError("E1's table is the thesis's: its config names statistics: thesis")
    check_keys(config, THESIS_KEYS, "E1's table")
    freeze = freeze_record(no_freeze=no_freeze, deviation=deviation, config_path=config_path)
    seeds = config.get("seeds")
    if not isinstance(seeds, list) or not seeds:
        raise ValueError("E1's table names the seeds it reads (`seeds`)")
    sessions, sources = _sessions(list(config["sessions"]))
    items_path = _path(str(config["items_from"]))
    items = config_items(items_path)
    interim, interim_sources = interim_from(list(config.get("interim_items_from", [])), REPO)
    h1_names = config.get("h1_interim_items_from")
    h1_interim, h1_interim_sources = (
        (None, None) if h1_names is None else interim_from(list(h1_names), REPO)
    )
    models = tuple(
        ArmModel(
            label=str(m["label"]),
            name=str(m["name"]),
            reasoning=None if m.get("reasoning") is None else str(m["reasoning"]),
            c4_from=None if m.get("c4_from") is None else str(m["c4_from"]),
            c5_from=None if m.get("c5_from") is None else str(m["c5_from"]),
        )
        for m in config["models"]
    )
    table = build_instruction_arm(
        sessions,
        ArmConfig(
            models=models,
            store=str(config["store"]),
            seed=int(config["seed"]),
            seeds=tuple(int(s) for s in seeds),
            items=items,
            contrast_model=None
            if config.get("c3_c4_model") is None
            else str(config["c3_c4_model"]),
            interim_items=interim or None,
            h1_interim_items=h1_interim,
        ),
        bias=_bias(config["bias_from"]),
        h4_reference=_h4_reference(config.get("h4_table")),
    )
    return {
        "name": config["name"],
        "sessions_files": sources,
        "items_from": {"file": str(config["items_from"]), "sha256": sha256_file(items_path)},
        "interim_items_from": interim_sources,
        "h1_interim_items_from": h1_interim_sources,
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
