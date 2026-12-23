"""E7's table (card GV47): the judge checked against a rule and a second model, not people.

Usage:
    uv run python -P research/scripts/judge_check.py \
        --config research/configs/judge-check-table.json \
        --out research/results/gv-judge-check.json [--deviation docs/log/<entry>.md] [--no-freeze]

The config names the judge check's runner config (`run_config`, research/configs/judge-check.json,
whose `draw`, `model` and `seeds` the run must have used), the folder its run wrote (`run`:
results.jsonl, census.jsonl and draw.json; `make run CONFIG=research/configs/judge-check.json
MODEL=<the second judge> LIVE=1` writes .engram/runs/judge-check-live), the resampling seed
(`seed`), the disagreement sample's size and seed (`sample`, `sample_seed`), the file naming the
checkpoints where the rule scorer scores a plain refusal as a leak (`sensitivity.items_from`,
research/results/h1-refusal-leaks.json; its 29 access-control checkpoints are counted apart, as
E7(a) registers, and its forgetting ones are not) and optionally the interim items
(`interim_items_from`); no other key. research/analysis/judge_check.py computes every figure;
the draw is re-derived from the census and refused when it differs from the runner config's.
The result records the freeze as every thesis table does (`--deviation`, `--no-freeze`;
research/analysis/freeze.py), the sha256 of each file it read, and never a reply's text, nor a
path outside the repository: draw.json's source run or config recorded as one is refused
(`check_source_paths`; the runner records such a folder as `<outside the repository>`). The
fixture's table
(research/configs/judge-check-table-fixture.json, `make judge-check FIXTURE=1`) is a pipeline
check written under .engram/, not a result.
"""

from __future__ import annotations

import argparse
import json
import posixpath
import re
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

from analysis.freeze import config_path_of, freeze_record
from analysis.judge_check import check_no_text, judge_check_table, refusal_leak_items
from analysis.partner import check_keys
from analysis.registered import interim_from
from scripts.results_io import REPO, load_config, sha256_file, write_result

KEYS = (
    "name",
    "kind",
    "experiment",
    "card",
    "statistics",
    "run_config",
    "run",
    "seed",
    "sample",
    "sample_seed",
    "sensitivity",
    "interim_items_from",
)


def _jsonl(path: Path) -> list[dict[str, Any]]:
    out = []
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.strip():
            value = json.loads(line)
            if not isinstance(value, dict):
                raise ValueError(f"{path}: every line is a JSON object")
            out.append(value)
    return out


OUTSIDE = "<outside the repository>"
"""What the runner records for a source run or config outside the repository
(packages/runner/src/judge-check.ts, OUTSIDE_REPOSITORY): never its path."""


def check_source_paths(source: Any) -> None:
    """Refuse a draw.json whose source names a path outside the repository: an absolute path (a
    drive, a root or a home folder) or one that climbs out of it would carry a machine's folder
    names into the result. The runner records such a folder as OUTSIDE (card GV51)."""
    if not isinstance(source, Mapping):
        return
    for key in ("config", "run"):
        value = source.get(key)
        if value is None or value == OUTSIDE:
            continue
        raw = str(value).replace("\\", "/")
        # Normalised first (card GV51's fix pass): a folder then `..` climbs out as surely as a
        # leading `..`; and a leading `~` names a home folder.
        text = posixpath.normpath(raw) if raw else raw
        if (
            raw.startswith("~")
            or text.startswith("/")
            or re.match(r"^[A-Za-z]:", text) is not None
            or text == ".."
            or text.startswith("../")
        ):
            raise ValueError(
                f"draw.json's source {key} {value!r} is a path outside the repository; the runner "
                f"records such a folder as {OUTSIDE!r}, so no machine's folder reaches the result"
            )


def compute(
    config: Mapping[str, Any],
    deviation: Path | None = None,
    *,
    no_freeze: bool = False,
    config_path: str | None = None,
    root: Path = REPO,
) -> dict[str, Any]:
    if config.get("statistics") != "thesis":
        raise ValueError("E7's table is the thesis's: its config names statistics: thesis")
    check_keys(config, KEYS, "E7's judge check")
    freeze = freeze_record(no_freeze=no_freeze, deviation=deviation, config_path=config_path)
    run_config_path = root / str(config["run_config"])
    run_config = load_config(run_config_path)
    run = root / str(config["run"])
    files = {name: run / name for name in ("results.jsonl", "census.jsonl", "draw.json")}
    for name, path in files.items():
        if not path.is_file():
            raise FileNotFoundError(
                f"{path}: the judge check's run holds no {name}; run make run "
                f"CONFIG={config['run_config']} first"
            )
    rows = _jsonl(files["results.jsonl"])
    census = _jsonl(files["census.jsonl"])
    record = json.loads(files["draw.json"].read_text(encoding="utf-8"))
    check_source_paths(record.get("source"))
    refusal: frozenset[str] = frozenset()
    refusal_source = None
    sensitivity = config.get("sensitivity")
    if isinstance(sensitivity, Mapping) and sensitivity.get("items_from"):
        path = root / str(sensitivity["items_from"])
        refusal = refusal_leak_items(json.loads(path.read_text(encoding="utf-8")))
        refusal_source = {
            "file": sensitivity["items_from"],
            "sha256": sha256_file(path),
            "counted_apart": {"kind": "access", "checkpoints": len(refusal)},
        }
    interim, interim_sources = interim_from(list(config.get("interim_items_from", [])), root)
    table = judge_check_table(
        rows,
        census,
        record,
        run_config,
        refusal_items=refusal,
        seed=int(config["seed"]),
        sample_seed=int(config["sample_seed"]),
        sample=int(config["sample"]),
        interim_items=interim or None,
    )
    result = {
        "name": config["name"],
        "experiment": config.get("experiment"),
        "run_config": {"file": config["run_config"], "sha256": sha256_file(run_config_path)},
        "run": {
            "folder": config["run"],
            "files": {name: sha256_file(path) for name, path in sorted(files.items())},
            "source": record.get("source"),
        },
        "refusal_leak_items_from": refusal_source,
        "interim_items_from": interim_sources,
        **table,
        "freeze": freeze,
    }
    check_no_text(result)
    return result


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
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
