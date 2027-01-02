"""The freeze manifest (research/analysis/freeze.py): print it, or write a milestone from it.

Usage:
    uv run python -P research/scripts/analysis_hash.py [--json]
    uv run python -P research/scripts/analysis_hash.py --freeze <name> [--tag <tag>] [--date <iso>]

Prints every file whose change can alter a registered table or decision, one line each (its
class, path and sha256: the analysis package, the thesis table scripts and every research module
they or the analysis package import with each parent package's `__init__.py`, the converter and
every workspace file it imports by value, walked transitively into workspace packages, the thesis
table configs less their excluded keys, and the parts of the input files those configs name),
then the combined sha256;
`--json` prints the manifest as JSON. `--freeze <name>` writes the milestone
`research/configs/freeze/<name>.json` from the current tree (the orchestrating session runs
`make analysis-freeze NAME=prereg-v1` before that tag; none precedes the interim runs, card PC21),
never over an existing one. No model, no network, no tag.
"""

from __future__ import annotations

import argparse
import datetime
import json
from collections.abc import Sequence
from pathlib import Path

from analysis.freeze import REPO, build_manifest, require_safe_path, write_milestone


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--json", action="store_true")
    parser.add_argument("--freeze", default=None, help="write the milestone of this name")
    parser.add_argument("--tag", default=None, help="the tag the milestone's commit carries")
    parser.add_argument("--date", default=None, help="the milestone's date, ISO (default today)")
    parser.add_argument("--root", type=Path, default=REPO, help=argparse.SUPPRESS)
    args = parser.parse_args(argv)
    require_safe_path("make analysis-hash and make analysis-freeze")
    if args.freeze is not None:
        path = write_milestone(
            args.freeze,
            args.root,
            tag=args.tag or args.freeze,
            date=args.date or datetime.date.today().isoformat(),
        )
        print(f"wrote {path}")
        return 0
    manifest = build_manifest(args.root)
    if args.json:
        print(json.dumps(manifest, indent=2, sort_keys=True))
        return 0
    for entry in manifest["files"]:
        print(f"{entry['class']} {entry['path']} {entry['sha256']}")
    print(f"combined {manifest['combined_sha256']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
