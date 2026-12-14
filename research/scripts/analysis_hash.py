"""Print the sha256 of the analysis code, the hash the freeze records (research/analysis/freeze.py).

Usage:
    uv run python research/scripts/analysis_hash.py [--script research/scripts/h1_table.py]...
        [--json] [--out <file>]

Prints the sha256 of `research/analysis/` (every file but Python's caches, line endings made
"\\n"), the hash the `prereg-interim` tag's `milestone` entry records (the pre-registration,
"Before the `prereg-interim` tag"), and with `--script` the sha256 of each named results script,
which an arm's card records for its own. `--json` prints the record a table config's `hold_to`
takes (`analysis_sha256`, every file's hash, `script_sha256` when one script is named), and
`--out` writes it to a file a config can name as its `hold_to`; neither writes under
`research/results/`. It reads files only; no model, no network, no tag.
"""

from __future__ import annotations

import argparse
import json
from collections.abc import Sequence
from pathlib import Path

from analysis.freeze import analysis_hash, file_sha256
from scripts.results_io import REPO, dumps_result


def record(scripts: Sequence[Path]) -> dict[str, object]:
    analysis = analysis_hash()
    out: dict[str, object] = {
        "analysis_sha256": analysis["sha256"],
        "covers": "research/analysis/",
        "files": analysis["files"],
        "recorded_in": "the docs/log entry that records this hash (the tag's milestone entry, or an arm's card)",
    }
    if scripts:
        hashes = {Path(s).as_posix(): file_sha256(REPO / s) for s in scripts}
        out["scripts"] = hashes
        if len(hashes) == 1:
            out["script_sha256"] = next(iter(hashes.values()))
    return out


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--script", type=Path, action="append", default=[])
    parser.add_argument("--json", action="store_true")
    parser.add_argument("--out", type=Path, default=None)
    args = parser.parse_args(argv)
    for script in args.script:
        if not (REPO / script).is_file():
            parser.error(f"no script at {script}")
    data = record(args.script)
    if args.out is not None:
        if (REPO / "research" / "results").resolve() in (REPO / args.out).resolve().parents:
            parser.error("the record is not a result: write it outside research/results/")
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(dumps_result(data), encoding="utf-8", newline="\n")
    if args.json:
        print(json.dumps(data, indent=2, sort_keys=True))
    else:
        print(f"research/analysis/ {data['analysis_sha256']}")
        for name, digest in sorted(dict(data.get("scripts", {})).items()):  # type: ignore[call-overload]
            print(f"{name} {digest}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
