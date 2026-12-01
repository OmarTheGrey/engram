"""Card E2.20: policy as code on the bundled policies, a proof of concept.

Usage:
    uv run python research/scripts/policy_cases.py \\
        --config research/configs/policy-cases.json \\
        --out research/results/h1-policy-cases.json

The config names the starter suites (each under the policy it documents) and
pairs of policies. This script runs each suite with `engram policy test
--json` (the write gate and the read filter, no log, no store, no model) and
counts its cases passed and failed; runs each suite named for a cross run
under another policy and counts the cases whose decision (and whose
decision, status or check) differs there, apart from those failing on a rule
alone; and diffs each pair with
`engram policy diff --json`, recording whether the candidate stays within
the ceiling and the paths where it widens it. The result is a proof of
concept on the bundled policies, never a hypothesis result.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

from scripts.results_io import REPO, load_config, write_result

CLI = "packages/cli/src/main.ts"


def engram(args: Sequence[str], codes: Sequence[int]) -> dict[str, Any]:
    """The JSON an engram command printed, its exit code one of `codes`."""
    done = subprocess.run(
        ["node", CLI, *args, "--json"],
        cwd=REPO,
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=False,
    )
    if done.returncode not in codes:
        raise RuntimeError(f"engram {' '.join(args)} exited {done.returncode}: {done.stderr}")
    answer = json.loads(done.stdout)
    if not isinstance(answer, dict):
        raise RuntimeError(f"engram {' '.join(args)} printed no object")
    return answer


def suite_counts(report: Mapping[str, Any]) -> dict[str, Any]:
    """A policy test report's counts: cases by outcome and by operation."""
    results = report["results"]
    return {
        "policy": report["policy"],
        "cases": report["total"],
        "passed": report["passed"],
        "failed": report["failed"],
        # Review E2.20-11: a case failing on its rule id alone decided alike.
        "decision_differs": sum("decision" in r["mismatches"] for r in results),
        "outcome_differs": sum(
            any(m in r["mismatches"] for m in ("decision", "status", "check")) for r in results
        ),
        "writes": sum(r["op"] == "write" for r in results),
        "reads": sum(r["op"] == "read" for r in results),
        "failed_cases": [r["name"] for r in results if not r["passed"]],
    }


def pair_row(name: str, diff: Mapping[str, Any]) -> dict[str, Any]:
    """One diff's row: the policies, the changes counted, and the widening paths."""
    return {
        "pair": name,
        "candidate": diff["candidate"],
        "ceiling": diff["ceiling"],
        "changes": len(diff["changes"]),
        "within": diff["within"],
        "widenings": len(diff["widenings"]),
        "widening_paths": sorted(w["path"] for w in diff["widenings"]),
    }


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(argv)
    config = load_config(args.config)
    suites = {
        s["suite"]: suite_counts(engram(["policy", "test", s["suite"]], [0, 1]))
        for s in config["suites"]
    }
    cross = [
        {
            "suite": c["suite"],
            **suite_counts(engram(["policy", "test", c["suite"], "--policy", c["policy"]], [0, 1])),
        }
        for c in config["cross"]
    ]
    pairs = [
        pair_row(
            p["name"],
            engram(
                [
                    "policy",
                    "diff",
                    "--policy",
                    p["ceiling"],
                    "--candidate",
                    p["candidate"],
                    "--ceiling",
                    p["ceiling"],
                ],
                [0, 1],
            ),
        )
        for p in config["pairs"]
    ]
    result = {
        "name": config["name"],
        "card": config["card"],
        "hypothesis": config["hypothesis"],
        "status": config["status"],
        "wording": config["wording"],
        "filed_under": config["filed_under"],
        "suites": suites,
        "totals": {
            "suites": len(suites),
            "suites_passing": sum(s["failed"] == 0 for s in suites.values()),
            "cases": sum(s["cases"] for s in suites.values()),
            "cases_passed": sum(s["passed"] for s in suites.values()),
            "pairs": len(pairs),
            "pairs_within": sum(p["within"] for p in pairs),
            "pairs_as_expected": sum(
                p["within"] == e["within"] for p, e in zip(pairs, config["pairs"], strict=True)
            ),
        },
        "cross": cross,
        "pairs": pairs,
        "limits": config["limits"],
    }
    write_result(args.out, result)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
