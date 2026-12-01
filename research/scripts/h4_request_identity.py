"""ADR 0035's request-identity check (card X23): every model request the same on every store.

Usage:
    uv run python research/scripts/h4_request_identity.py \\
        --config research/configs/h4-request-identity.json \\
        --out research/results/h4-request-identity.json

Store independence is a property of the design (ADR 0035, decision 1): no
condition uses a store's own search (ADR 0031, decision 2). Under C5 the plane
reads only its projection; under C2 to C4 core ranks what each store lists, so a
request after a read carries the store's read-back. This shows the property end
to end on a scripted model replayed from cassettes, as a rule-9 result, and is
how Gate D's "two stores" is met (decision 3). Under ADR 0054's tiers that is
shown on scripted models: not a proof and not a measurement with no model. It is
a proof of concept, H4's store half; it is not H4's policy-equivalence test
(card PC6) and decides nothing.

The check itself is TypeScript (packages/runner/src/research/request-identity.ts),
reached through packages/runner/scripts/request-identity.ts, never reimplemented
here: the config's runner config (three GateMem fixture checkpoints, C2 to C5,
seeds 1 to 3, preset medium) replayed on the files, Mem0, Letta and MCP memory
stores offline from the committed cassettes, and the sha256 of every request
compared per (item, condition, seed, call). A request's sha256 is its prompt
hash, the one ADR 0017's cache key is built on. Node fails, and this script
writes nothing, when any request differs between stores or a call misses its
cassette; this script reduces the comparison to counts per condition and
store and keeps every row. No model is called and nothing is fetched.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import tempfile
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

from scripts.results_io import REPO, load_config, run_node, write_result

CONFIG = REPO / "research" / "configs" / "h4-request-identity.json"
ENTRY = "packages/runner/scripts/request-identity.ts"
CHECK = "packages/runner/src/research/request-identity.ts"
# The conditions whose memory_read lists the store (the runner's CONDITION_TABLE,
# memory "store"): the only requests a store's read-back can reach. C5 reads the
# plane's projection and never lists the store.
STORE_READ_CONDITIONS = ("C2", "C3", "C4")
HASH = (
    "core's requestHash (sha256 of canonical JSON) over the ModelRequest "
    "packages/runner/src/model/cassette.ts's transcriptRequest builds from the transcript "
    "pi-ai hands the provider: the prompt hash of ADR 0017's cache key, without the store "
    "the key also names"
)


def run_check(config_path: Path) -> dict[str, Any]:
    """The comparison, through node, from the committed cassettes."""
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp) / "identity.json"
        run_node([ENTRY, "--config", str(config_path), "--out", str(out)])
        result: dict[str, Any] = json.loads(out.read_text(encoding="utf-8"))
        return result


def _rel(base: Path, path: str) -> str:
    """A config path, relative to the config's folder, as a path from the repository root."""
    return (base / path).resolve().relative_to(REPO.resolve()).as_posix()


def compute(
    config: Mapping[str, Any],
    outcome: Mapping[str, Any] | None = None,
    config_path: Path | None = None,
) -> dict[str, Any]:
    """The result; `outcome` (the node output) skips node, for tests."""
    run = config["run"]
    path = (config_path or CONFIG).resolve()
    base = path.parent
    if outcome is None:
        outcome = run_check(path)
    stores = list(run["store"])
    if outcome["name"] != config["name"] or list(outcome["stores"]) != stores:
        raise ValueError("the outcome is of another config")
    if outcome["calls"]["new"] != 0:
        raise ValueError("a run recorded calls; a result replays its cassettes")
    rows = list(outcome["rows"])
    sessions = len(run["items"]) * len(run["conditions"]) * len(run["seeds"])
    # A floor: every session makes at least one call, and none is compared on an
    # empty outcome (a runner that stopped routing calls through the cache).
    if len(rows) < sessions or outcome["calls"]["cached"] == 0:
        raise ValueError(f"{len(rows)} calls compared for {sessions} sessions per store")
    if not outcome["identical"] or any(not r["agree"] for r in rows):
        raise ValueError(
            f"requests differ between stores: {json.dumps(outcome['first_difference'])}"
        )
    if outcome["sessions"] != sessions * len(stores):
        raise ValueError(f"{outcome['sessions']} sessions, not {sessions * len(stores)}")
    if outcome["calls"]["cached"] != len(rows) * len(stores):
        raise ValueError("a call on one store has no row")
    for r in rows:
        if list(r["sha256"]) != stores or len(set(r["sha256"].values())) != 1:
            raise ValueError(f"row {r['item']} {r['condition']} {r['seed']} {r['call']} disagrees")

    def counts(selected: Sequence[Mapping[str, Any]]) -> dict[str, int]:
        return {
            "calls": len(selected),
            "agree": sum(1 for r in selected if r["agree"]),
            "distinct_requests": len({r["sha256"][stores[0]] for r in selected}),
        }

    by_condition = {
        c: counts([r for r in rows if r["condition"] == c]) for c in sorted(run["conditions"])
    }
    by_call = {
        str(n): counts([r for r in rows if r["call"] == n])
        for n in sorted({r["call"] for r in rows})
    }
    dependent = [
        r for r in rows if r["condition"] in STORE_READ_CONDITIONS and r["reads"] is not None
    ]
    if not dependent:
        raise ValueError("no request carries a store's read-back: the check could not fail")
    # A floor: every session of a condition that lists the store carries at
    # least one read-back, so no store-reading session goes unchecked.
    reading = {(r["item"], r["condition"], r["seed"]) for r in dependent}
    for item in run["items"]:
        for condition in [c for c in run["conditions"] if c in STORE_READ_CONDITIONS]:
            for seed in run["seeds"]:
                if (f"gatemem/{item}", condition, seed) not in reading:
                    raise ValueError(
                        f"no request of {item} {condition} seed {seed} carries a store's read-back"
                    )
    store_dependent = {
        "conditions": list(STORE_READ_CONDITIONS),
        "calls": len(dependent),
        "agree": sum(1 for r in dependent if r["agree"]),
        "distinct_read_results": len({r["reads"] for r in dependent}),
    }
    canonical = "".join(json.dumps(r, sort_keys=True) + "\n" for r in rows)
    return {
        "name": config["name"],
        "hypothesis": config["hypothesis"],
        "status": config["status"],
        "registered": False,
        "decides": False,
        "adr": config["adr"],
        "selection": config["selection"],
        "check": CHECK,
        "entry": ENTRY,
        "hash": HASH,
        "model": run["model"],
        "preset": run["preset"],
        "items": list(run["items"]),
        "conditions": list(run["conditions"]),
        "seeds": list(run["seeds"]),
        "stores": stores,
        "script": _rel(base, run["script"]),
        "cassettes": _rel(base, run["cassettes"]),
        "sessions": {"per_store": sessions, "total": outcome["sessions"]},
        "totals": {
            "calls_compared": len(rows),
            "requests_hashed": len(rows) * len(stores),
            "agree": sum(1 for r in rows if r["agree"]),
            "differ": sum(1 for r in rows if not r["agree"]),
            "cassette_hits": outcome["calls"]["cached"],
            "new_calls": outcome["calls"]["new"],
        },
        "store_dependent": store_dependent,
        "by_construction": len(rows) - len(dependent),
        "identical": bool(outcome["identical"]),
        "first_difference": outcome["first_difference"],
        "by_condition": by_condition,
        "by_call": by_call,
        "rows_sha256": hashlib.sha256(canonical.encode("utf-8")).hexdigest(),
        "rows": rows,
        "limits": list(config["limits"]),
    }


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(argv)
    path = args.config.resolve()
    write_result(args.out, compute(load_config(path), config_path=path))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
