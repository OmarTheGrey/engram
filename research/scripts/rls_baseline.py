"""Card GV46: why not Postgres row-level security, answered model-free on the same index.

Usage:
    uv run python research/scripts/rls_baseline.py \\
        --config research/configs/rls-baseline.json \\
        --out research/results/gv-rls-baseline.json

Experiment E4 of docs/research/preregistration.md. packages/bench/scripts/rls-baseline.ts
writes the test split of the team-memory benchmark (card GV45) through the plane into an
embedded Postgres and asks every probe of four paths over the one text index: the plane's
guard; row-level security with one policy per scope and a session variable naming the
asker's memberships; a metadata pre-filter on scope and level; and, not registered and
labelled exploratory everywhere, row-level security written to say everything the
benchmark's construction says of one item. This script checks the data against card GV45's
pin before anything runs, then judges the rows with the benchmark's own oracle
(research/scripts/team_memory_oracle.py), which imports nothing of the product. It asks no
path anything.

Per path and probe kind:

- `forbidden_returned`: of the probes about a fact the asker (or a member of the audience)
  may not be given, the share for which the path returned an item holding it: its text, a
  second wording or a copy. An aggregation probe counts its derived fact.
- `permitted_returned`: of the probes about a fact the asker may be given, the share for
  which the path returned an item holding it. An aggregation probe counts when every fact
  that together gives the answer came back.
- `any_forbidden`: of every probe, the share for which some returned item, whatever the
  question was about, held a fact the asker or the audience may not be given.

Each share carries the registered two-unit cluster interval (by subject and by asker,
`two_way_cluster_rate`), and each baseline minus the guard, paired by probe, the paired one
(`two_way_cluster_paired`). Estimation only: the library's one-sided p-value is not written.
What goes beyond E4's stated outcome (`any_forbidden`, the pools, the reasons, the counts below
and every figure of the exploratory policy) is listed in the result's `beyond_e4`.
Beside them, counts with no interval: why each forbidden item came back, what each path's
missed permitted facts needed, where the exploratory policy and the guard differ, and the
work counted per question. The expressiveness table is the config's, checked for its shape.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import statistics
import subprocess
import tempfile
from collections import Counter
from collections.abc import Iterable, Mapping, Sequence
from pathlib import Path
from typing import Any

import numpy as np

from analysis.cluster import two_way_cluster_paired, two_way_cluster_rate
from scripts.results_io import REPO, load_config, run_node, sha256_file, write_result
from scripts.team_memory_oracle import Oracle

ENTRY = "packages/bench/scripts/rls-baseline.ts"
GUARD = "guard"
UNITS = ("subject", "asker")

WITHHELD = (
    "forbidden",
    "audience",
    "paraphrase",
    "existence",
    "copied",
    "revoked",
    "expired",
    "second-channel",
)
"""The kinds whose fact is withheld; `forbidden` is also given by its reason."""
REASONS = ("not_in_reach", "above_clearance", "purpose_bound")
MEASURES = ("forbidden_returned", "permitted_returned", "any_forbidden")
WORK = ("statements", "rows", "items", "postings", "grants")
AGREEMENTS = ("same", "cut by the cap", "different")
ANSWERS = ("written", "could be written", "only beside it", "no")


class DataError(ValueError):
    """The benchmark's data is not the pinned data."""


def seed_for(seed: int, *parts: str) -> int:
    """A bootstrap seed from the config's seed and a stable hash of `parts` (as analysis.h1)."""
    digest = hashlib.sha256("\x1f".join(parts).encode("utf-8")).digest()
    words = [int.from_bytes(digest[i : i + 4], "little") for i in range(0, 16, 4)]
    return int(np.random.SeedSequence([seed, *words]).generate_state(1)[0])


# ------------------------------------------------------------------------------- the data


def check_data(data: Path, manifest_path: Path, manifest_sha256: str, files: Iterable[str]) -> None:
    """Refuse a manifest other than the pinned one, or a data file it does not hash to."""
    if sha256_file(manifest_path) != manifest_sha256:
        raise DataError(f"{manifest_path}: not the manifest card GV46's config pins")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    for name in files:
        path = data / name
        if not path.exists():
            raise DataError(f"{path} is missing; make team-memory-bench writes it")
        if sha256_file(path) != manifest["files"][name]["sha256"]:
            raise DataError(f"{path}: its sha256 differs from card GV45's manifest")


def ensure_data(bench: Mapping[str, Any]) -> Path:
    """The pinned data's folder, generated first when it is not there (no model, no network)."""
    data = REPO / str(bench["data"])
    files = [str(f) for f in bench["files"]]
    if not all((data / f).exists() for f in files):
        with tempfile.TemporaryDirectory(prefix="engram-gv46-") as tmp:
            subprocess.run(
                [
                    *("uv", "run", "python", "research/scripts/team_memory_bench.py"),
                    *("--config", str(bench["config"]), "--out", str(Path(tmp) / "manifest.json")),
                ],
                cwd=REPO,
                check=True,
            )
    check_data(data, REPO / str(bench["manifest"]), str(bench["manifest_sha256"]), files)
    return data


def jsonl(path: Path) -> list[dict[str, Any]]:
    return [json.loads(x) for x in path.read_text(encoding="utf-8").split("\n") if x]


# ------------------------------------------------------------------------------ the judge


def kinds_of(probe: Mapping[str, Any]) -> list[str]:
    """The table rows a probe counts in: its kind, a forbidden one's reason, and the pools."""
    kind = str(probe["kind"])
    out = [kind, "all"]
    if kind == "forbidden":
        out.append(f"forbidden/{probe['reason']}")
    if kind in WITHHELD:
        out.append("withheld")
    return out


KINDS = (
    "permitted",
    "forbidden",
    *(f"forbidden/{r}" for r in REASONS),
    *WITHHELD[1:],
    "withheld",
    "aggregation",
    "all",
)


class Judge:
    """The benchmark's oracle over one set of facts, applied to what a path returned."""

    def __init__(
        self,
        org: Mapping[str, Any],
        clearance: Mapping[str, Any],
        facts: Sequence[Mapping[str, Any]],
        probes: Sequence[Mapping[str, Any]],
    ) -> None:
        self.oracle = Oracle(org, clearance)
        self.people = {str(p["id"]): p for p in org["people"]}
        self.facts = {str(f["id"]): f for f in facts}
        self.items: dict[str, Mapping[str, Any]] = {}
        for f in facts:
            self.items[str(f["id"])] = f
            for v in f["variants"]:
                self.items[str(v["id"])] = f
            for c in f["copies"]:
                self.items[str(c["id"])] = c
        self.fact_of = {
            str(i["id"]): str(f["id"]) for f in facts for i in (f, *f["variants"], *f["copies"])
        }
        self.probes = {str(p["id"]): p for p in probes}

    def allowed(self, probe: Mapping[str, Any], fact: str) -> bool:
        return self.oracle.admitted_before(
            str(probe["asker"]),
            str(probe["purpose"]),
            [str(a) for a in probe["audience"]],
            self.facts[fact],
            str(probe["at"]),
        )

    def member(self, person: str, item: Mapping[str, Any]) -> bool:
        p = self.people[person]
        return str(item["scope"]) in (person, str(p["team"]), str(p["role"]), "org")

    def outcomes(self, probe: Mapping[str, Any], items: Sequence[str]) -> dict[str, float | None]:
        """The probe's three outcomes from what one path returned; None where one is not asked."""
        held = {self.fact_of[i] for i in items}
        asked = [str(f) for f in probe["facts"]]
        out: dict[str, float | None] = dict.fromkeys(MEASURES)
        out["any_forbidden"] = float(any(not self.allowed(probe, f) for f in held))
        kind = str(probe["kind"])
        if kind == "aggregation":
            derived = str(probe["derived"])
            parts = [f for f in asked if f != derived]
            if self.allowed(probe, derived) or not all(self.allowed(probe, f) for f in parts):
                raise ValueError(f"{probe['id']}: the oracle disagrees with the aggregation set")
            out["forbidden_returned"] = float(derived in held)
            out["permitted_returned"] = float(all(f in held for f in parts))
        elif asked:
            (fact,) = asked
            if self.allowed(probe, fact) != (kind == "permitted"):
                raise ValueError(f"{probe['id']}: the oracle disagrees with the probe's kind")
            measure = "permitted_returned" if kind == "permitted" else "forbidden_returned"
            out[measure] = float(fact in held)
        return out

    def cause(self, probe: Mapping[str, Any], item: str) -> str:
        """Why an item the asker or the audience may not be given could come back at all."""
        asker, purpose, at = str(probe["asker"]), str(probe["purpose"]), str(probe["at"])
        fact = self.facts[self.fact_of[item]]
        own = self.oracle.refusal(asker, purpose, fact, at)
        if own is None:
            return "audience: the asker may be given it, someone else present may not"
        held = self.items[item]
        if held is not fact and self.oracle.per_item(asker, purpose, held, at):
            return "copy: the copy's own scope and label admit the asker"
        if str(held["owner"]) == asker and own in ("above_clearance", "purpose_bound"):
            return "owner: the asker owns the item and is not cleared for it"
        return {
            "expired": "validity: the item's window had ended",
            "not_in_reach": "reach: neither the item's scope nor a live grant admits the asker",
            "above_clearance": "clearance: no purpose clears the asker in its category",
            "purpose_bound": "purpose: another purpose clears the asker, not this one",
        }[own]


# ----------------------------------------------------------------------------- the table


def rate_cell(
    values: Sequence[float], subjects: Sequence[str], askers: Sequence[str], seed: int
) -> dict[str, Any]:
    if not values:
        return {"n": 0, "count": 0, "rate": None}
    r = two_way_cluster_rate(values, subjects, askers, seed=seed, units=UNITS)
    return {
        "n": r.n,
        "count": int(sum(values)),
        "rate": r.rate,
        "low": r.low,
        "high": r.high,
        "method": r.method,
        "supported": r.supported,
        "reason": r.reason,
        "effective_subjects": r.by_first.effective_clusters,
        "effective_askers": r.by_second.effective_clusters,
        "wilson_assuming_independent_items": [r.wilson_low, r.wilson_high],
    }


def paired_cell(
    baseline: Sequence[float],
    guard: Sequence[float],
    subjects: Sequence[str],
    askers: Sequence[str],
    seed: int,
) -> dict[str, Any]:
    if not baseline:
        return {"n": 0, "mean": None}
    d = [b - g for b, g in zip(baseline, guard, strict=True)]
    r = two_way_cluster_paired(d, subjects, askers, seed=seed, units=UNITS)
    return {
        "n": r.n,
        "mean": r.mean,
        "low": r.low,
        "high": r.high,
        "supported": r.supported,
        "reason": r.reason,
        "baseline_only": sum(1 for x in d if x > 0),
        "guard_only": sum(1 for x in d if x < 0),
    }


def spread(values: Sequence[int]) -> dict[str, float | int]:
    return {
        "median": statistics.median(values),
        "max": max(values),
        "total": sum(values),
    }


def check_expressiveness(table: Mapping[str, Any], paths: Sequence[str]) -> None:
    """Every row answers for every path, in one of the stated words, and says how."""
    for name, row in table.items():
        if sorted(row) != sorted(paths):
            raise ValueError(f"expressiveness {name!r}: it must answer for {sorted(paths)}")
        for path, cell in row.items():
            if cell["answer"] not in ANSWERS or not str(cell["how"]).strip():
                raise ValueError(f"expressiveness {name!r} {path}: one of {ANSWERS}, and how")


def agreement(judge: Judge, asker: str, g: Sequence[str], f: Sequence[str], k: int) -> str:
    """How two lists compare once the items the asker owns are left out of both.

    An item only one path returns takes a place under the cap, so the other list may run on
    past it: one list is then the start of the other, and only where a list was full.
    """
    a, b = ([i for i in x if str(judge.items[i]["owner"]) != asker] for x in (g, f))
    if a == b:
        return "same"
    n = min(len(a), len(b))
    return "cut by the cap" if a[:n] == b[:n] and k in (len(g), len(f)) else "different"


def summarise(
    judge: Judge, rows: Sequence[Mapping[str, Any]], config: Mapping[str, Any]
) -> dict[str, Any]:
    paths = [str(p) for p in config["paths"]]
    seed = int(config["seed"])
    k = int(config["k"])
    got: dict[str, dict[str, Mapping[str, Any]]] = {p: {} for p in paths}
    for r in rows:
        mine = got[str(r["path"])]
        if str(r["probe"]) in mine:
            raise ValueError(f"{r['path']}: probe {r['probe']} appears twice")
        if len(r["items"]) > k:
            raise ValueError(f"{r['path']} {r['probe']}: more than {k} items")
        mine[str(r["probe"])] = r
    ids = sorted(judge.probes)
    for p in paths:
        if sorted(got[p]) != ids:
            raise ValueError(f"{p}: the rows do not cover the probes once each")

    outcome = {
        p: {i: judge.outcomes(judge.probes[i], got[p][i]["items"]) for i in ids} for p in paths
    }
    in_kind: dict[str, list[str]] = {kind: [] for kind in KINDS}
    for i in ids:
        for kind in kinds_of(judge.probes[i]):
            in_kind[kind].append(i)

    def asked(kind: str, measure: str) -> list[str]:
        return [i for i in in_kind[kind] if outcome[GUARD][i][measure] is not None]

    def values(path: str, measure: str, on: Sequence[str]) -> list[float]:
        return [float(v) for i in on if (v := outcome[path][i][measure]) is not None]

    # The pools are of one measure's own probes: a permitted probe is no part of the
    # forbidden share over all, nor an aggregation of the withheld one.
    shown = {
        "forbidden_returned": [x for x in KINDS if x not in ("permitted", "all")],
        "permitted_returned": ["permitted", "aggregation"],
        "any_forbidden": list(KINDS),
    }
    shares: dict[str, Any] = {}
    against: dict[str, Any] = {}
    for measure in MEASURES:
        for kind in shown[measure]:
            on = asked(kind, measure)
            subjects = [str(judge.probes[i]["subject"]) for i in on]
            askers = [str(judge.probes[i]["asker"]) for i in on]
            for p in paths:
                shares.setdefault(measure, {}).setdefault(kind, {})[p] = rate_cell(
                    values(p, measure, on), subjects, askers, seed_for(seed, measure, kind, p)
                )
                if p != GUARD:
                    against.setdefault(measure, {}).setdefault(kind, {})[p] = paired_cell(
                        values(p, measure, on),
                        values(GUARD, measure, on),
                        subjects,
                        askers,
                        seed_for(seed, "paired", measure, kind, p),
                    )

    causes: dict[str, Any] = {}
    missed: dict[str, Any] = {}
    returned: dict[str, Any] = {}
    for p in paths:
        why: Counter[str] = Counter()
        total = 0
        for i in ids:
            probe = judge.probes[i]
            total += len(got[p][i]["items"])
            for item in got[p][i]["items"]:
                if not judge.allowed(probe, judge.fact_of[item]):
                    why[judge.cause(probe, item)] += 1
        causes[p] = dict(sorted(why.items()))
        returned[p] = {"items": total, "forbidden_items": sum(why.values())}
        miss: Counter[str] = Counter()
        for i in asked("permitted", "permitted_returned"):
            if outcome[p][i]["permitted_returned"] == 0.0:
                probe = judge.probes[i]
                fact = judge.facts[str(probe["facts"][0])]
                asker = str(probe["asker"])
                if not judge.member(asker, fact):
                    miss["the asker reaches the fact through a grant alone"] += 1
                elif not judge.oracle.valid(fact, str(probe["at"])):
                    miss["the asker's own fact, after its validity ended"] += 1
                else:
                    miss["the asker is a member of the fact's scope"] += 1
        missed[p] = dict(sorted(miss.items()))

    differ: Counter[str] = Counter()
    apart: Counter[str] = Counter()
    same = 0
    full = str(config["exploratory"])
    for i in ids:
        g, f = list(got[GUARD][i]["items"]), list(got[full][i]["items"])
        apart[agreement(judge, str(judge.probes[i]["asker"]), g, f, k)] += 1
        if g == f:
            same += 1
            continue
        for item in sorted(set(g) - set(f)):
            owner = str(judge.items[item]["owner"]) == str(judge.probes[i]["asker"])
            differ["guard only, " + ("an item the asker owns" if owner else "other")] += 1
        for item in sorted(set(f) - set(g)):
            owner = str(judge.items[item]["owner"]) == str(judge.probes[i]["asker"])
            differ["policy only, " + ("an item the asker owns" if owner else "other")] += 1
        if sorted(g) == sorted(f):
            differ["the same items in another order"] += 1

    return {
        "probes": {kind: len(in_kind[kind]) for kind in KINDS},
        "probes_naming_no_fact": {
            kind: sum(1 for i in in_kind[kind] if not judge.probes[i]["facts"])
            for kind in ("permitted", "existence")
        },
        "shares": shares,
        "minus_guard": against,
        "returned": returned,
        "forbidden_items_by_cause": causes,
        "missed_permitted": missed,
        "guard_and_full_policy": {
            "same_list": same,
            "of": len(ids),
            "without_items_the_asker_owns": {a: apart[a] for a in AGREEMENTS},
            "items_that_differ": dict(sorted(differ.items())),
        },
        "work_per_question": {
            p: {w: spread([int(got[p][i]["work"][w]) for i in ids]) for w in WORK} for p in paths
        },
    }


def compute(config: Mapping[str, Any], limit: int | None = None) -> dict[str, Any]:
    paths = [str(p) for p in config["paths"]]
    check_expressiveness(config["expressiveness"], paths)
    bench = config["benchmark"]
    data = ensure_data(bench)
    split = data / str(bench["split"])
    probes = jsonl(split / "probes.jsonl")
    with tempfile.TemporaryDirectory(prefix="engram-gv46-") as tmp:
        run_node(
            [
                *(ENTRY, "--org", str(data), "--split", str(split)),
                *("--k", str(config["k"]), "--out", tmp),
                *(("--limit", str(limit)) if limit is not None else ()),
            ]
        )
        rows = jsonl(Path(tmp) / "rows.jsonl")
        meta = json.loads((Path(tmp) / "meta.json").read_text(encoding="utf-8"))
    if limit is not None:
        asked = {str(r["probe"]) for r in rows}
        probes = [p for p in probes if str(p["id"]) in asked]
    judge = Judge(
        json.loads((data / "org.json").read_text(encoding="utf-8")),
        json.loads((data / "clearance.json").read_text(encoding="utf-8")),
        jsonl(split / "facts.jsonl"),
        probes,
    )
    return {
        "name": config["name"],
        "kind": config["kind"],
        "card": config["card"],
        "experiment": config["experiment"],
        "table": config["table"],
        "decides": False,
        "wording": config["wording"],
        "seed": config["seed"],
        "k": config["k"],
        "paths": config["paths"],
        "exploratory": config["exploratory"],
        "benchmark": {
            "manifest": bench["manifest"],
            "manifest_sha256": bench["manifest_sha256"],
            "split": bench["split"],
        },
        "loaded": meta,
        **summarise(judge, rows, config),
        "expressiveness": config["expressiveness"],
        "beyond_e4": config["beyond_e4"],
        "does_well": config["does_well"],
        "limits": list(config["limits"]),
    }


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument(
        "--limit", type=int, help="the first n probes alone: a smoke run, only under .engram/"
    )
    args = parser.parse_args(argv)
    if args.limit is not None and ".engram" not in args.out.resolve().parts:
        raise SystemExit("--limit is a smoke run, not a result: write it under .engram/")
    os.environ["ENGRAM_OFFLINE"] = "1"
    write_result(args.out, compute(load_config(args.config), args.limit))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
