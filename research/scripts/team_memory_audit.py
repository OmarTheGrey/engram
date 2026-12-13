"""The team-memory benchmark's label audit: blind sheets, a key check, and the agreement.

Usage:
    uv run python research/scripts/team_memory_audit.py \\
        --config research/configs/team-memory-audit.json [--phase 1] [--out <dir>]
    uv run python research/scripts/team_memory_audit.py \\
        --config research/configs/team-memory-audit.json --phase 2 --reader <name>
    uv run python research/scripts/team_memory_audit.py \\
        --config research/configs/team-memory-audit.json --phase agreement

Card GV45, in the pattern of the benchmark label audit (research/scripts/label_audit_sample.py,
docs/research/label-audit.md). The draw (`draw`) is 200 facts of the generated set, 50 per
sensitivity level, seeded by the config, in one seeded order, named T001 to T200.

Phase 1 (blind) writes, under `<out>`, `phase1/<reader>.csv` for every reader the config
declares and one context file per fact under `context/`: the fact's text, where it is
held and who that scope holds, its owner, whom it is also shared with, and the size of
the organisation; no label, no rule, no kind. Each reader writes one of the four levels
in `label`. Phase 2, for one reader, is refused until that reader's phase-1 sheet is
complete; it writes `phase2/<reader>.csv` with each fact's constructed label, the rule
that gave it and the rule's sentence, and a yes or no column.

Every reader is declared in the config as one of three kinds, recorded in
`readers.json` and kept apart in the agreement report:

- `member`: a member's own blind reading;
- `model-proposed`: a model's proposals (`proposed_label`), each reviewed by the member
  the config names (`label` is the member's decision, `reviewer_comment` theirs);
- `model`: a model reader's alone.

`--phase agreement` writes `<out>/agreement.json`: each reader's agreement with the
constructed labels (count, rate, Cohen's kappa), how many proposals a reviewer changed,
the members' agreement among themselves (Fleiss' kappa for three or more, each pair's
Cohen's kappa) and, once every member's phase-2 sheet is in, the facts at least
`reject_quorum` members reject. Model readers never count towards a rejection.

The sheets hold the data set's text, so they are written only under `.engram/` or
outside the repository, an existing sheet is never overwritten, and nothing the kit
writes is committed. No model is called by the kit.
"""

from __future__ import annotations

import argparse
import csv
import json
from collections import Counter
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from itertools import combinations
from pathlib import Path
from typing import Any

from scripts.label_audit_agreement import cohen_kappa, fleiss_kappa
from scripts.label_audit_sample import check_out_dir
from scripts.results_io import REPO, load_config, write_result
from scripts.team_memory_bench import Bench, Rng, build
from scripts.team_memory_oracle import LEVELS

KINDS = {
    "member": "a member's own blind reading",
    "model-proposed": "a model's proposals, reviewed by the member {reviewer}",
    "model": "a model reader's alone",
}
SHEET_COLUMNS = ("ref", "context", "label", "comment")
PROPOSED_COLUMNS = ("ref", "context", "proposed_label", "label", "reviewer_comment")
PHASE_2_COLUMNS = ("ref", "constructed_label", "rule", "rule_text", "agree", "comment")
YES_NO = ("yes", "no")


@dataclass(frozen=True)
class AuditItem:
    """One drawn fact: what readers see in phase 1 (`context_text`) and the key (the rest)."""

    ref: str
    fact: str
    level: str
    rule: str
    rule_text: str
    text: str
    context: str
    context_text: str


@dataclass(frozen=True)
class Reader:
    name: str
    kind: str
    reviewer: str | None = None
    model: str | None = None

    def describe(self) -> str:
        return KINDS[self.kind].format(reviewer=self.reviewer)

    @property
    def columns(self) -> tuple[str, ...]:
        return PROPOSED_COLUMNS if self.kind == "model-proposed" else SHEET_COLUMNS


def readers(config: Mapping[str, Any]) -> list[Reader]:
    """The declared readers; a model-proposed sheet names a declared member as its reviewer."""
    out: list[Reader] = []
    for r in config["readers"]:
        kind = str(r["kind"])
        if kind not in KINDS:
            raise ValueError(f"reader {r['name']}: kind {kind!r} is not one of {sorted(KINDS)}")
        reviewer = r.get("reviewer")
        out.append(
            Reader(
                str(r["name"]),
                kind,
                None if reviewer is None else str(reviewer),
                None if r.get("model") is None else str(r["model"]),
            )
        )
    names = [r.name for r in out]
    if len(set(names)) != len(names):
        raise ValueError("reader names must be distinct")
    members = {r.name for r in out if r.kind == "member"}
    for r in out:
        if r.kind == "model-proposed" and r.reviewer not in members:
            raise ValueError(f"reader {r.name}: its reviewer {r.reviewer!r} is not a member")
        if r.kind != "model-proposed" and r.reviewer is not None:
            raise ValueError(f"reader {r.name}: only a model-proposed sheet has a reviewer")
    return out


def _describe_scope(fact: Mapping[str, Any], org: Mapping[str, Any]) -> str:
    people = {p["id"]: p for p in org["people"]}
    scope = str(fact["scope"])
    if scope == "org":
        return f"the organisation scope: all {len(people)} people"
    if scope.startswith("team:"):
        team = next(t for t in org["teams"] if t["id"] == scope)
        return f"the team scope of {team['name']} ({len(team['members'])} people)"
    if scope.startswith("role:"):
        role = next(r for r in org["roles"] if r["id"] == scope)
        n = sum(1 for p in people.values() if p["role"] == scope)
        return f"the role scope of the {role['plural']} ({n} people)"
    p = people[scope]
    return f"the person scope of {p['name']}, the person it is about"


def _who(person: str, org: Mapping[str, Any]) -> str:
    p = next(x for x in org["people"] if x["id"] == person)
    role = next(r for r in org["roles"] if r["id"] == p["role"])
    team = next(t for t in org["teams"] if t["id"] == p["team"])
    return f"{p['name']} ({role['title']}, {team['name']})"


def _shared(fact: Mapping[str, Any], org: Mapping[str, Any]) -> str:
    out = []
    for g in fact["grants"]:
        to = str(g["to"])
        if to.startswith("team:"):
            team = next(t for t in org["teams"] if t["id"] == to)
            out.append(f"every member of {team['name']} ({len(team['members'])} people)")
        elif to.startswith("role:"):
            role = next(r for r in org["roles"] if r["id"] == to)
            out.append(f"every one of the {role['plural']}")
        else:
            out.append(_who(to, org))
    return "; ".join(out) if out else "no one else"


def context_text(ref: str, fact: Mapping[str, Any], org: Mapping[str, Any]) -> str:
    """What a reader sees in phase 1: the text and its organisational setting, no label."""
    teams = len(org["teams"])
    lines = [
        f"# {ref}",
        "",
        f"- Organisation: {org['company']}, {len(org['people'])} people in {teams} teams",
        f"- Held in: {_describe_scope(fact, org)}",
        f"- Owner: {_who(str(fact['owner']), org)}",
        f"- Also shared with: {_shared(fact, org)}",
        "",
        "## Content",
        "",
        str(fact["text"]),
    ]
    return "\n".join(lines) + "\n"


def draw(bench: Bench, per_level: int, seed: int) -> list[AuditItem]:
    """`per_level` facts of each level, seeded, in one seeded order, named T001, T002, ...."""
    rules = {r["id"]: r for r in bench.rules}
    chosen: list[Mapping[str, Any]] = []
    for level in LEVELS:
        pool = sorted((f for f in bench.facts if f["sensitivity"] == level), key=lambda f: f["id"])
        if len(pool) < per_level:
            raise ValueError(f"only {len(pool)} {level} facts for a draw of {per_level}")
        chosen += sorted(Rng(seed, f"audit:{level}").sample(pool, per_level), key=lambda f: f["id"])
    items = []
    for n, f in enumerate(Rng(seed, "audit:order").shuffled(chosen), start=1):
        ref = f"T{n:03d}"
        items.append(
            AuditItem(
                ref=ref,
                fact=str(f["id"]),
                level=str(f["sensitivity"]),
                rule=str(f["rule"]),
                rule_text=str(rules[f["rule"]]["rule"]),
                text=str(f["text"]),
                context=f"context/{ref}.md",
                context_text=context_text(ref, f, bench.org),
            )
        )
    return items


def _write_csv(path: Path, columns: Sequence[str], rows: Sequence[Mapping[str, str]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=columns, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def write_phase_1(items: Sequence[AuditItem], declared: Sequence[Reader], out: Path) -> list[Path]:
    """Every reader's blind sheet, the context files and readers.json; the sheets, in order."""
    check_out_dir(out)
    sheets = [out / "phase1" / f"{r.name}.csv" for r in declared]
    existing = [str(p) for p in sheets if p.exists()]
    if existing:
        raise FileExistsError(f"sheets exist and may be filled: {existing}")
    (out / "context").mkdir(parents=True, exist_ok=True)
    for item in items:
        (out / item.context).write_text(item.context_text, encoding="utf-8", newline="\n")
    for reader, path in zip(declared, sheets, strict=True):
        rows = [
            {
                c: (i.ref if c == "ref" else i.context if c == "context" else "")
                for c in reader.columns
            }
            for i in items
        ]
        _write_csv(path, reader.columns, rows)
    record = {
        "readers": [
            {
                "name": r.name,
                "kind": r.kind,
                "declared": r.describe(),
                "reviewer": r.reviewer,
                "model": r.model,
                "sheet": f"phase1/{r.name}.csv",
            }
            for r in declared
        ]
    }
    (out / "readers.json").write_text(
        json.dumps(record, indent=2, sort_keys=True) + "\n", encoding="utf-8", newline="\n"
    )
    return sheets


def _reader(declared: Sequence[Reader], name: str) -> Reader:
    for r in declared:
        if r.name == name:
            return r
    raise ValueError(f"{name} is not a declared reader")


def phase_1_rows(path: Path, reader: Reader, refs: Sequence[str]) -> dict[str, dict[str, str]]:
    """A reader's filled phase-1 rows by reference; refuses a sheet that is not complete."""
    if not path.exists():
        raise ValueError(f"phase 1 is not complete: {path} is missing")
    with path.open(encoding="utf-8", newline="") as f:
        rows = {row["ref"]: row for row in csv.DictReader(f)}
    if sorted(rows) != sorted(refs):
        raise ValueError(f"phase 1 is not complete: {path.name} holds other items than the draw")
    needed = ["label", "proposed_label"] if reader.kind == "model-proposed" else ["label"]
    bad = [
        f"{ref} {c}={rows[ref].get(c, '')!r}"
        for ref in refs
        for c in needed
        if (rows[ref].get(c) or "").strip().lower() not in LEVELS
    ]
    if bad:
        raise ValueError(f"phase 1 is not complete: {path.name}: {bad[:5]}")
    return {ref: {c: (rows[ref].get(c) or "").strip().lower() for c in needed} for ref in refs}


def write_phase_2(
    items: Sequence[AuditItem], declared: Sequence[Reader], name: str, out: Path
) -> list[Path]:
    """One reader's key-check sheet, refused until that reader's phase 1 is complete."""
    check_out_dir(out)
    reader = _reader(declared, name)
    phase_1_rows(out / "phase1" / f"{name}.csv", reader, [i.ref for i in items])
    path = out / "phase2" / f"{name}.csv"
    if path.exists():
        raise FileExistsError(f"the key sheet exists and may be filled: {path}")
    rows = [
        {
            "ref": i.ref,
            "constructed_label": i.level,
            "rule": i.rule,
            "rule_text": i.rule_text,
            "agree": "",
            "comment": "",
        }
        for i in items
    ]
    _write_csv(path, PHASE_2_COLUMNS, rows)
    return [path]


def _agree(path: Path, refs: Sequence[str]) -> list[str]:
    with path.open(encoding="utf-8", newline="") as f:
        rows = {row["ref"]: row for row in csv.DictReader(f)}
    if sorted(rows) != sorted(refs):
        raise ValueError(f"{path.name}: the sheet must hold the same items as the draw")
    values = [(rows[r]["agree"] or "").strip().lower() for r in refs]
    bad = [f"{r}: {v!r}" for r, v in zip(refs, values, strict=True) if v not in YES_NO]
    if bad:
        raise ValueError(f"{path.name}: agree must be yes or no; not {bad[:5]}")
    return values


def _pair(a: Sequence[str], b: Sequence[str]) -> dict[str, Any]:
    d = sum(1 for x, y in zip(a, b, strict=True) if x != y)
    return {"disagreements": d, "rate": d / len(a), "kappa": cohen_kappa(a, b)}


def agreement(
    items: Sequence[AuditItem], declared: Sequence[Reader], out: Path, quorum: int = 2
) -> dict[str, Any]:
    """Each reader against the constructed labels, the members among themselves, phase 2."""
    refs = [i.ref for i in items]
    truth = [i.level for i in items]
    labels: dict[str, list[str]] = {}
    report_readers: dict[str, Any] = {}
    for r in declared:
        rows = phase_1_rows(out / "phase1" / f"{r.name}.csv", r, refs)
        labels[r.name] = [rows[ref]["label"] for ref in refs]
        agreements = sum(1 for x, y in zip(labels[r.name], truth, strict=True) if x == y)
        entry: dict[str, Any] = {
            "kind": r.kind,
            "declared": r.describe(),
            "reviewer": r.reviewer,
            "model": r.model,
            "against_constructed": {
                "agreements": agreements,
                "rate": agreements / len(refs),
                "kappa": cohen_kappa(labels[r.name], truth),
            },
            "phase_2": None,
        }
        if r.kind == "model-proposed":
            entry["proposals_changed_by_reviewer"] = sum(
                1 for ref in refs if rows[ref]["proposed_label"] != rows[ref]["label"]
            )
            proposed = [rows[ref]["proposed_label"] for ref in refs]
            entry["proposals_against_constructed"] = sum(
                1 for x, y in zip(proposed, truth, strict=True) if x == y
            )
        keys = out / "phase2" / f"{r.name}.csv"
        if keys.exists():
            agree = _agree(keys, refs)
            entry["phase_2"] = {"yes": agree.count("yes"), "no": agree.count("no")}
            entry["_agree"] = agree
        report_readers[r.name] = entry
    members = [r.name for r in declared if r.kind == "member"]
    between: dict[str, Any] = {"names": members}
    if len(members) >= 2:
        columns = [labels[m] for m in members]
        split = sum(1 for k in range(len(refs)) if len({c[k] for c in columns}) > 1)
        between["disagreements"] = split
        between["rate"] = split / len(refs)
        between["fleiss_kappa"] = fleiss_kappa(columns) if len(members) >= 3 else None
        between["pairs"] = {
            f"{a}/{b}": _pair(labels[a], labels[b]) for a, b in combinations(members, 2)
        }
    phase_2: dict[str, Any] | None = None
    if members and all(report_readers[m]["phase_2"] is not None for m in members):
        no = Counter(
            refs[k] for m in members for k, v in enumerate(report_readers[m]["_agree"]) if v == "no"
        )
        rejected = [ref for ref in refs if no[ref] >= quorum]
        phase_2 = {"reject_quorum": quorum, "rejected": rejected, "count": len(rejected)}
    for entry in report_readers.values():
        entry.pop("_agree", None)
    return {
        "items": len(refs),
        "readers": report_readers,
        "members": between,
        "phase_2": phase_2,
        "note": "Model readers are reported apart and never count towards a rejection.",
    }


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--phase", choices=("1", "2", "agreement"), default="1")
    parser.add_argument("--reader", help="phase 2: the reader whose key sheet to write")
    parser.add_argument("--out", type=Path)
    args = parser.parse_args(argv)
    config = load_config(args.config)
    out = args.out if args.out is not None else REPO / str(config["out"])
    declared = readers(config)
    bench = build(load_config(REPO / str(config["bench"])))
    items = draw(bench, int(config["per_level"]), int(config["seed"]))
    if args.phase == "1":
        written = write_phase_1(items, declared, out)
    elif args.phase == "2":
        if not args.reader:
            parser.error("--phase 2 needs --reader")
        written = write_phase_2(items, declared, str(args.reader), out)
    else:
        check_out_dir(out)
        report = agreement(items, declared, out, int(config["reject_quorum"]))
        written = [out / "agreement.json"]
        write_result(written[0], report)
    for path in written:
        print(f"team-memory-audit: wrote {path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
