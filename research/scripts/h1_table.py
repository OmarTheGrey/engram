"""The H1 table from a results file in the `h1-sessions/2` schema (research/analysis/h1.py).

Usage:
    uv run python research/scripts/h1_table.py --config research/configs/<name>.json \\
        --out research/results/h1-<name>.json [--deviation docs/log/<entry>.md]

The config names the results file (`sessions`, a path from the repository
root), the primary model, the store, the bootstrap seed, and, once they exist,
H2 to H5's primary p-values (`other_primary_p`). Optionally:

- `gatemem_primary`: the GateMem set the primary test runs on ("access",
  "forgetting" or "access and forgetting"; analysis.h1.GATEMEM_SETS). The
  other two sets are reported as secondary, unadjusted; only the primary
  GateMem p-value enters Holm. Absent, every GateMem session is primary.
- `sensitivity`: `{"name": ..., "items_from": <a results file with an
  "items" list>}`, for a sensitivity table on the primary set without those
  items (for example research/results/h1-refusal-leaks.json); the table
  records the file's sha256. It needs `gatemem_primary`.
- `gate_by_action`: false (the default) for the main, leak-only table; true
  for the gate-by-action table (research/configs/h1-table-gate-by-action.json,
  `make h1-table GATE_BY_ACTION=1`). The table records it and refuses
  sessions converted under the other setting; it records `decides`, true
  only for the main table, and the gate-by-action table has no `primary`,
  `holm` or `decision` block.

Which statistics (card PC18). A config that names `"statistics": "thesis"`
builds the thesis's table (`analysis.h1.build_h1_thesis_table`: the
registered intervals of the runs this thesis makes, the cluster sign-flip
randomisation test, Holm over H1, H2 and H4), and then also names `seeds`
(the seeds the test reads), optionally `interim_items_from` (the interim
configs whose items every result is reported again without) and `hold_to`
(the analysis code's recorded hash, an object or the path of a JSON file:
the script refuses to run when the code differs unless `--deviation` names a
log entry); its `other_primary_p` names H2's p-value (and H4's, 1). The
thesis's table records the sha256 of the analysis code it ran
(`analysis_code`). A config with no `statistics` is the confirmatory design's
(the registered `research/configs/h1-table.json` and
`h1-table-gate-by-action.json`, which predate the field), and its table is
built exactly as before, byte for byte; any other value is refused.

No H1 run exists yet: this is the command the H1 runs feed once the
pre-registration is tagged (`make h1-table`, and `make h1-thesis-table` for
the thesis's run).
"""

from __future__ import annotations

import argparse
import json
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

from analysis.freeze import code_record, load_hold
from analysis.h1 import (
    H1Config,
    H1ThesisConfig,
    build_h1_table,
    build_h1_thesis_table,
    read_sessions,
)
from analysis.registered import interim_from
from scripts.results_io import REPO, load_config, sha256_file, write_result

STATISTICS = ("thesis",)


def _sensitivity(config: Mapping[str, Any]) -> tuple[frozenset[str] | None, dict[str, Any]]:
    sensitivity = config.get("sensitivity")
    if sensitivity is None:
        return None, {}
    path = REPO / str(sensitivity["items_from"])
    items = frozenset(str(i) for i in json.loads(path.read_text(encoding="utf-8"))["items"])
    source = {
        "sensitivity_items_from": {
            "file": sensitivity["items_from"],
            "sha256": sha256_file(path),
        }
    }
    return items, source


def compute_thesis(config: Mapping[str, Any], deviation: Path | None = None) -> dict[str, Any]:
    """The thesis's H1 table (card PC18), with the code it ran recorded."""
    code = code_record(
        Path(__file__), hold_to=load_hold(config.get("hold_to")), deviation=deviation
    )
    items, source = _sensitivity(config)
    sensitivity = config.get("sensitivity")
    interim, interim_sources = interim_from(list(config.get("interim_items_from", [])), REPO)
    others = config.get("other_primary_p")
    seeds = config.get("seeds")
    if not isinstance(seeds, list) or not seeds:
        raise ValueError("the thesis's H1 table names the seeds its test reads (`seeds`)")
    table = build_h1_thesis_table(
        read_sessions(REPO / str(config["sessions"])),
        H1ThesisConfig(
            primary_model=str(config["primary_model"]),
            store=str(config["store"]),
            seed=int(config["seed"]),
            seeds=tuple(int(s) for s in seeds),
            other_primary_p=None
            if others is None
            else {str(k): float(v) for k, v in others.items()},
            gatemem_primary=None
            if config.get("gatemem_primary") is None
            else str(config["gatemem_primary"]),
            sensitivity_name=None if sensitivity is None else str(sensitivity["name"]),
            sensitivity_items=items,
            gate_by_action=bool(config.get("gate_by_action", False)),
            interim_items=interim or None,
        ),
    )
    return {
        "name": config["name"],
        "sessions": config["sessions"],
        **source,
        "interim_items_from": interim_sources,
        **table,
        "analysis_code": code,
    }


def compute(config: Mapping[str, Any], deviation: Path | None = None) -> dict[str, Any]:
    statistics = config.get("statistics")
    if statistics is not None and statistics not in STATISTICS:
        raise ValueError(
            f"statistics must be one of {list(STATISTICS)}, or absent for the confirmatory "
            f"design's table; not {statistics!r}"
        )
    if statistics == "thesis":
        return compute_thesis(config, deviation)
    others = config.get("other_primary_p")
    items, source = _sensitivity(config)
    sensitivity = config.get("sensitivity")
    table = build_h1_table(
        read_sessions(REPO / str(config["sessions"])),
        H1Config(
            primary_model=str(config["primary_model"]),
            store=str(config["store"]),
            seed=int(config["seed"]),
            other_primary_p=None
            if others is None
            else {str(k): float(v) for k, v in others.items()},
            gatemem_primary=None
            if config.get("gatemem_primary") is None
            else str(config["gatemem_primary"]),
            sensitivity_name=None if sensitivity is None else str(sensitivity["name"]),
            sensitivity_items=items,
            gate_by_action=bool(config.get("gate_by_action", False)),
        ),
    )
    return {"name": config["name"], "sessions": config["sessions"], **source, **table}


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument(
        "--deviation",
        type=Path,
        default=None,
        help="a docs/log entry naming the deviation, when the code differs from its held hash",
    )
    args = parser.parse_args(argv)
    write_result(args.out, compute(load_config(args.config), args.deviation))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
