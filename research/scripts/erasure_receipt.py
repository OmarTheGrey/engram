"""Card E9.14: the signed erasure receipt on fixture logs, a proof of concept.

Usage:
    uv run python research/scripts/erasure_receipt.py \\
        --config research/configs/erasure-receipt.json \\
        --out research/results/h3-erasure-receipt.json

The core suite the config names (packages/core/test/unit/receipt.test.ts)
builds a chained, keyed fixture log per case with a seeded salt source and a
seeded digest key, writes alice's memories through the plane over a fake
store, offboards her (handing a role over), issues the receipt signed with a
fixed Ed25519 key, and verifies it against the log and the store in each of
the config's cases: as issued (under redaction, and under shred with the
SQLite file and write-ahead log read), after a later write, what the verifier
cannot prove (no trusted key, the store not given, a store with a history of
its own, the log's pages not read under shred), and each tampering of the
receipt, the log or the store. With ENGRAM_RECEIPT_OUT naming a folder, it
writes what each case answered there. This script runs it once with vitest
on SQLite (offline, no model) and records, per case, the verdict expected and
given, the check it failed at and the checks left unchecked; how many cases
matched; how many tamperings were detected (invalid); how many unprovable
cases answered unchecked, never valid; and the envelope's sha256, which is
fixed by the log, the clock and the key.

No model is called. The result is a proof of concept on fixture logs, never
a hypothesis result.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

from scripts.results_io import REPO, load_config, write_result

VITEST = "node_modules/vitest/vitest.mjs"


def run_suite(files: Sequence[str], out: Path) -> bool:
    """Run the suite with vitest on SQLite, its record into `out`; whether it passed."""
    env = {
        **os.environ,
        "ENGRAM_RECEIPT_OUT": str(out),
        "ENGRAM_OFFLINE": "1",
        # The record is SQLite's; Postgres runs of the same file write none.
        "ENGRAM_PG": "skip",
    }
    done = subprocess.run(
        ["node", VITEST, "run", *files],
        cwd=REPO,
        env=env,
        check=False,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if done.returncode != 0:
        sys.stderr.write(done.stdout[-20000:] + done.stderr[-5000:])
    return done.returncode == 0


def load_record(folder: Path) -> dict[str, Any]:
    path = folder / "records.json"
    if not path.exists():
        raise RuntimeError(f"the suite wrote no record ({path.name}); did it run?")
    record = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(record, dict):
        raise RuntimeError("the record is not a JSON object")
    return record


def count(
    record: Mapping[str, Any], tampering: Sequence[str], unprovable: Sequence[str]
) -> dict[str, Any]:
    """The counts, from the suite's record (see the module docstring)."""
    cases = list(record["cases"])
    names = [c["case"] for c in cases]
    missing = [t for t in [*tampering, *unprovable] if t not in names]
    if missing:
        raise RuntimeError(f"the record has no case named {missing[0]!r}")
    matched = [
        c
        for c in cases
        if c["verdict"] == c["expected"]["verdict"]
        and c["failed_at"] == c["expected"]["failed"]
        and c["unchecked"] == c["expected"]["unchecked"]
    ]
    tampered = [c for c in cases if c["case"] in tampering]
    open_cases = [c for c in cases if c["case"] in unprovable]
    return {
        "cases": cases,
        "totals": {
            "cases": len(cases),
            "matched": len(matched),
            "tampering": len(tampered),
            "tampering_detected": sum(1 for c in tampered if c["verdict"] == "invalid"),
            "unprovable": len(open_cases),
            "unprovable_unchecked": sum(1 for c in open_cases if c["verdict"] == "unchecked"),
            "valid": sum(1 for c in cases if c["verdict"] == "valid"),
        },
        "envelope": {
            "sha256": record["envelope_sha256"],
            "bytes": record["envelope_bytes"],
        },
        "receipt": record["receipt"],
    }


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(argv)
    config = load_config(args.config)
    with tempfile.TemporaryDirectory(prefix="engram-receipt-") as tmp:
        passed = run_suite(config["suite"], Path(tmp))
        counted = count(load_record(Path(tmp)), config["tampering"], config["unprovable"])
    result = {
        "name": config["name"],
        "card": config["card"],
        "hypothesis": config["hypothesis"],
        "status": config["status"],
        "decides": False,
        "wording": config["wording"],
        "filed_under": config["filed_under"],
        "suite": config["suite"],
        "suite_passed": passed,
        "limits": config["limits"],
        **counted,
    }
    write_result(args.out, result)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
