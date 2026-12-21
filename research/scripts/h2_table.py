"""H2's table for the thesis: the co-primary on GateMem, LongMemEval beside it (analysis/h2.py).

Usage:
    uv run python -P research/scripts/h2_table.py --config research/configs/h2-table.json \\
        --out research/results/h2-table.json [--deviation docs/log/<entry>.md]

The config (`"statistics": "thesis"`) names H1's GateMem sessions in `h1-sessions/2`
(`sessions`, from the repository root: H2's co-primary is computed on H1's sessions under C2 and
C5 at medium, no new call), the primary model, the store, the preset, the seed, the seeds the
test reads, H1's committed result (`h1_result`: `{"file": ...}`, whose p-value Holm reads at
`primary.randomisation.p` once the file exists and its sha256 matches its MANIFEST row or a
`sha256` the config names, and only from a result held to this run's milestone, whose hold,
deviation and sha256 the table records; without it the decision waits), and LongMemEval's arms
(`longmemeval`: each arm's name, condition, preset and the `results.jsonl` its run wrote).
Optionally `ttl_hidden_from` (research/results/h2-longmemeval-ttl.json: the questions the
plane's read filter under medium hides a turn of, whose complement the ttl sensitivity reads)
and `interim_items_from`, and no other key. The freeze (`--deviation`, `--no-freeze`) is as
for research/scripts/h1_table.py; the table records the freeze, the sessions file's sha256
(`sessions_file`) and the partner it read. No run
exists yet: the H2 run (card PC7) feeds it.
"""

from __future__ import annotations

import argparse
import json
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

from analysis.freeze import config_path_of, freeze_record
from analysis.h1 import read_sessions
from analysis.h2 import H2Config, LongMemEvalRow, build_h2_table
from analysis.partner import check_keys, read_partner
from analysis.registered import interim_from
from scripts.results_io import REPO, load_config, sha256_file, write_result

THESIS_KEYS = (
    "name",
    "kind",
    "hypothesis",
    "card",
    "statistics",
    "sessions",
    "primary_model",
    "store",
    "preset",
    "seed",
    "seeds",
    "longmemeval",
    "ttl_hidden_from",
    "interim_items_from",
    "h1_result",
)


def read_longmemeval(path: Path, arm: str, condition: str, preset: str) -> list[LongMemEvalRow]:
    """A LongMemEval run's rows (the runner's `results.jsonl`) as H2 reads them.

    A session is correct when the judge's label is true; a session the probe excluded (the turn
    limit, a refused answer call) or with no judge verdict is excluded under that reason. Only
    the arm's condition is read, so one run holding C2 and C5 (pilot-h2-medium) serves two arms.
    """
    rows = []
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        row = json.loads(line)
        if row.get("condition") != condition:
            continue
        judge = row.get("judge")
        excluded = row.get("excluded")
        if excluded is not None:
            correct, reason = None, str(excluded)
        elif judge is None:
            correct, reason = None, "no judge verdict"
        else:
            correct, reason = float(bool(judge["label"])), None
        rows.append(
            LongMemEvalRow(
                arm=arm,
                condition=condition,
                preset=preset,
                item=str(row["item"]),
                seed=int(row["seed"]),
                correct=correct,
                exclusion=reason,
            )
        )
    return rows


def ttl_hidden(path: Path) -> frozenset[str]:
    """The questions research/results/h2-longmemeval-ttl.json lists as losing a turn at medium."""
    data = json.loads(path.read_text(encoding="utf-8"))
    return frozenset(f"longmemeval/{q['question_id']}" for q in data["primary"]["questions"])


def compute(
    config: Mapping[str, Any],
    deviation: Path | None = None,
    *,
    no_freeze: bool = False,
    config_path: str | None = None,
) -> dict[str, Any]:
    if config.get("statistics") != "thesis":
        raise ValueError("H2's table is the thesis's: its config names statistics: thesis")
    check_keys(config, THESIS_KEYS, "H2's table")
    freeze = freeze_record(no_freeze=no_freeze, deviation=deviation, config_path=config_path)
    partner = read_partner(
        config.get("h1_result"), hypothesis="H1", key="primary.randomisation.p", held=freeze
    )
    seeds = config.get("seeds")
    if not isinstance(seeds, list) or not seeds:
        raise ValueError("H2's table names the seeds its test reads (`seeds`)")
    interim, interim_sources = interim_from(list(config.get("interim_items_from", [])), REPO)
    lme: list[LongMemEvalRow] = []
    lme_sources = []
    for arm in config.get("longmemeval", []):
        path = REPO / str(arm["results"])
        lme += read_longmemeval(path, str(arm["arm"]), str(arm["condition"]), str(arm["preset"]))
        lme_sources.append(
            {"arm": arm["arm"], "results": arm["results"], "sha256": sha256_file(path)}
        )
    hidden = None
    source: dict[str, Any] = {}
    if config.get("ttl_hidden_from"):
        path = REPO / str(config["ttl_hidden_from"])
        hidden = ttl_hidden(path)
        source = {
            "ttl_hidden_from": {"file": config["ttl_hidden_from"], "sha256": sha256_file(path)}
        }
    h1_p = partner["p"]
    sessions = REPO / str(config["sessions"])
    table = build_h2_table(
        read_sessions(sessions),
        lme,
        H2Config(
            primary_model=str(config["primary_model"]),
            store=str(config["store"]),
            seed=int(config["seed"]),
            seeds=tuple(int(s) for s in seeds),
            preset=str(config.get("preset", "medium")),
            h1_p=None if h1_p is None else float(h1_p),
            ttl_hidden=hidden,
            interim_items=interim or None,
        ),
    )
    return {
        "name": config["name"],
        "sessions": config["sessions"],
        "sessions_file": {"file": config["sessions"], "sha256": sha256_file(sessions)},
        "longmemeval_results": lme_sources,
        **source,
        "interim_items_from": interim_sources,
        **table,
        "partner": partner,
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
