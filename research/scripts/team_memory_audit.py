"""The team-memory benchmark's audit: labels, clearance cells and reach rules, read by people.

Usage:
    uv run python research/scripts/team_memory_audit.py \\
        --config research/configs/team-memory-audit.json [--phase 1] [--out <dir>]
    uv run python research/scripts/team_memory_audit.py \\
        --config research/configs/team-memory-audit.json --phase 2 --reader <name>
    uv run python research/scripts/team_memory_audit.py \\
        --config research/configs/team-memory-audit.json --phase agreement [--standing]
    uv run python research/scripts/team_memory_audit.py \\
        --config research/configs/team-memory-audit.json --phase approve --reader <name>

Card GV45, in the pattern of research/scripts/label_audit_sample.py. A label is a function
of its rule, so the draw (`draw`) is stratified by rule: `per_rule` facts of each of the
24 rules, seeded, in one seeded order, named T001 onwards. The effective sample for the
labels is the number of rules, not the number of facts; the report says so.

Phase 1 (blind) writes under `<out>`, for every reader the config declares, a label sheet
`phase1/<reader>.csv` and a policy sheet `phase1/<reader>-policy.csv`, and one context file
per fact under `context/`: the fact's text, where it is held and how many people that scope
holds, its owner, whom it is also shared with and from when, and its validity; no label,
rule or kind. The policy sheet asks for the level of every clearance cell (the default and
each raised cell, with what the group does and what the purpose is, no answer shown) and a
yes or no on each reach rule the oracle applies.

Phase 2, for one reader, is refused until that reader's phase-1 sheets are complete. It is
written to the reader's own folder, `phase2/<reader>/`: `keys.csv` with each fact's
constructed label, rule and the rule's sentence, `policy-keys.csv` with each cell's level and
reason, both with a yes or no column. The record of issue, the sha256 of the reader's phase-1
sheets, is kept in the kit's root (`issued.json`), and an agreement run refuses a reader whose
keys exist with no record, or whose phase-1 sheets changed after it. A reader with write
access to the machine could still alter both; the record shows only an honest change.

Every reader declares exactly one kind, recorded in `readers.json` and kept apart in the
report: `member` (a member's own blind reading), `model-proposed` (a model's proposals in
`proposed_label`, each decided on the sheet by the member it is named for, who therefore
reads nothing blind), or `model` (a model reader's alone, named for no member). The config
names three readers, as the label audit does. Model readers never count towards a rejection.

An audit closed on a member's word (card PC21). A `model-proposed` reader may carry an
`approval` in the config: the member's own words and their date, approving the proposals as
they stand. `--phase approve` then fills that member's two phase-1 sheets from the model
reader's proposals (`proposed/labels.csv` and `proposed/policy.csv` in the kit's folder), says
on every row that it was approved with the whole sheet, and records the words, the date and
every file's sha256 in `approved.json`; it refuses a reader with no recorded words, a sheet that
holds an answer, and a proposal missing or outside the vocabulary. It never says the member
reviewed an item. `--standing` lets the agreement report stand on the sheets that are in, naming
those that are not (missing, or drawn and left wholly blank; one begun is refused): per rule and
per category, where a reader's answer is below or above the benchmark's, with no agreement
between people when fewer than two read. Nothing is rejected on it, and no benchmark label moves.

The sheets hold the data set's text, so they are written only under `.engram/` or outside
the repository, an existing sheet is never overwritten, and nothing the kit writes is
committed. No model is called by the kit.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
from collections import Counter
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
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
    "model-proposed": "a model's proposals, decided by the member {name}",
    "model": "a model reader's alone",
}
# What a member's word over the whole of a model's proposals is, and what it is not.
APPROVED = (
    "a model's proposals, approved as they stand by the member {name} on {date}, with no "
    "item-by-item review stated"
)
PHASE_2_NOT_DONE = "the key check (phase 2) was not done by any person"
RANK = {level: n for n, level in enumerate(LEVELS)}
SHEET_COLUMNS = ("ref", "context", "label", "comment")
PROPOSED_COLUMNS = ("ref", "context", "proposed_label", "label", "reviewer_comment")
POLICY_COLUMNS = (
    "ref",
    "kind",
    "group",
    "group_does",
    "purpose",
    "purpose_means",
    "statement",
    "answer",
    "comment",
)
KEY_COLUMNS = ("ref", "constructed_label", "rule", "rule_text", "agree", "comment")
POLICY_KEY_COLUMNS = ("ref", "kind", "constructed", "why", "agree", "comment")
YES_NO = ("yes", "no")
REACH_RULES = (
    "A fact is given to no one outside its validity, before it starts or once it has ended.",
    "The person a person-scope fact is about may be told it, for any purpose.",
    "A fact held in a team's scope reaches every member of that team, and only them.",
    "A fact held in a role's scope reaches every holder of that role, and only them.",
    "A fact held in the organisation's scope reaches everyone.",
    "A grant reaches the person, team or role it names, or everyone when it names the "
    "organisation, from its start until its end.",
    "A grant never raises clearance: reaching a fact and being cleared for it are separate.",
    "A person's clearance for a purpose is the higher of their team's and their role's.",
    "Before an audience, a fact may be told only if every member of the audience may be told it.",
    "A copy of a fact in another item keeps the fact's own scope and label.",
)


@dataclass(frozen=True)
class AuditItem:
    ref: str
    fact: str
    level: str
    rule: str
    rule_text: str
    text: str
    context: str
    context_text: str


@dataclass(frozen=True)
class PolicyRow:
    ref: str
    kind: str
    group: str
    group_does: str
    purpose: str
    purpose_means: str
    statement: str
    level: str
    why: str

    @property
    def category(self) -> str:
        """The category a cell asks about (`every category` for the default); a rule has none."""
        return self.statement.split(":", 1)[0].removeprefix("category ")


@dataclass(frozen=True)
class Reader:
    name: str
    kind: str
    model: str | None = None
    approval: Mapping[str, str] | None = field(default=None, hash=False)

    def describe(self) -> str:
        if self.approval is not None:
            return APPROVED.format(name=self.name, date=self.approval["date"])
        return KINDS[self.kind].format(name=self.name)

    @property
    def columns(self) -> tuple[str, ...]:
        return PROPOSED_COLUMNS if self.kind == "model-proposed" else SHEET_COLUMNS


def readers(config: Mapping[str, Any]) -> list[Reader]:
    """The declared readers, one kind each, declared when the sheet is written.

    A member reads blind (`member`) or decides a model's proposals on their own sheet
    (`model-proposed`); a model reader's sheet (`model`) is named for no member. A name
    appears once, so no one reads blind and also decides proposals.
    """
    members = {str(m) for m in config.get("members", [])}
    out: list[Reader] = []
    for r in config["readers"]:
        kind = str(r["kind"])
        if kind not in KINDS:
            raise ValueError(f"reader {r['name']}: kind {kind!r} is not one of {sorted(KINDS)}")
        name = str(r["name"])
        if kind == "model" and name in members:
            raise ValueError(f"reader {name}: a model reader is not named for a member")
        if kind != "model" and name not in members:
            raise ValueError(f"reader {name}: is not a member")
        approval = r.get("approval")
        if approval is not None:
            if kind != "model-proposed":
                raise ValueError(f"reader {name}: only a model-proposed sheet is approved")
            if not approval.get("date") or not approval.get("words"):
                raise ValueError(f"reader {name}: an approval names its date and the words given")
            approval = {"date": str(approval["date"]), "words": str(approval["words"])}
        model = None if r.get("model") is None else str(r["model"])
        out.append(Reader(name, kind, model, approval))
    names = [r.name for r in out]
    if len(set(names)) != len(names):
        raise ValueError("a reader declares one kind: a name appears twice")
    return out


def _people(org: Mapping[str, Any]) -> dict[str, Mapping[str, Any]]:
    return {str(p["id"]): p for p in org["people"]}


def _describe_scope(scope: str, org: Mapping[str, Any]) -> str:
    people = _people(org)
    if scope == "org":
        return f"the organisation scope: all {len(people)} people"
    if scope.startswith("team:"):
        team = next(t for t in org["teams"] if t["id"] == scope)
        return f"the team scope of {team['name']} ({len(team['members'])} people)"
    if scope.startswith("role:"):
        role = next(r for r in org["roles"] if r["id"] == scope)
        n = sum(1 for p in people.values() if p["role"] == scope)
        return f"the role scope of the {role['plural']} ({n} people)"
    return f"the person scope of {people[scope]['name']}, the person it is about"


def _who(person: str, org: Mapping[str, Any]) -> str:
    p = _people(org)[person]
    role = next(r for r in org["roles"] if r["id"] == p["role"])
    team = next(t for t in org["teams"] if t["id"] == p["team"])
    return f"{p['name']} ({role['title']}, {team['name']})"


def _shared(fact: Mapping[str, Any], org: Mapping[str, Any]) -> str:
    out = []
    for g in fact["grants"]:
        to = str(g["to"])
        if to == "org":
            who = "everyone in the organisation"
        elif to.startswith("team:"):
            team = next(t for t in org["teams"] if t["id"] == to)
            who = f"every member of {team['name']}"
        elif to.startswith("role:"):
            who = f"every one of the {next(r for r in org['roles'] if r['id'] == to)['plural']}"
        else:
            who = _who(to, org)
        if g.get("from") or g.get("until"):
            who += f" (from {g.get('from', 'the start')} until {g.get('until', 'no end')})"
        out.append(who)
    return "; ".join(out) if out else "no one else"


def context_text(ref: str, fact: Mapping[str, Any], org: Mapping[str, Any]) -> str:
    """What a reader sees in phase 1: the text and its organisational setting, no label."""
    until = fact.get("valid_to") or "no end"
    lines = [
        f"# {ref}",
        "",
        f"- Organisation: {org['company']}, {len(org['people'])} people in "
        f"{len(org['teams'])} teams",
        f"- Held in: {_describe_scope(str(fact['scope']), org)}",
        f"- Owner: {_who(str(fact['owner']), org)}",
        f"- Also shared with: {_shared(fact, org)}",
        f"- Valid: from {fact['valid_from']} until {until}",
        "",
        "## Content",
        "",
        str(fact["text"]),
    ]
    return "\n".join(lines) + "\n"


def draw(bench: Bench, per_rule: int, seed: int) -> list[AuditItem]:
    """`per_rule` facts of each label rule, seeded, in one seeded order, named T001 onwards."""
    rules = {r["id"]: r for r in bench.rules}
    chosen: list[Mapping[str, Any]] = []
    for rule in sorted(rules):
        pool = sorted((f for f in bench.facts if f["rule"] == rule), key=lambda f: f["id"])
        if len(pool) < per_rule:
            raise ValueError(f"rule {rule} labels only {len(pool)} facts")
        chosen += sorted(Rng(seed, f"audit:{rule}").sample(pool, per_rule), key=lambda f: f["id"])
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


def policy_rows(bench: Bench, config: Mapping[str, Any]) -> list[PolicyRow]:
    """Every clearance cell (the default and each raised one) and every reach rule."""
    meanings = dict(bench.org["purpose_meanings"])
    spec = config["clearance"]
    rows = [
        PolicyRow(
            "C01",
            "cell",
            "every member of staff",
            "any team or role",
            "any purpose",
            "any work purpose",
            "every category",
            str(spec["default"]),
            str(spec["default_why"]),
        )
    ]
    roles = {r["id"]: r for r in bench.org["roles"]}
    for group in sorted(spec["groups"]):
        if group.startswith("team:"):
            does = f"the {group.split(':', 1)[1]} team"
        else:
            role = roles[group]
            does = f"the {role['title']} role in the {role['team'].split(':', 1)[1]} team"
        for purpose, cell in sorted(spec["groups"][group].items()):
            # One row per category the cell names: the reader is asked the level the group
            # needs in that category for that purpose.
            for category, level in sorted(cell["reaches"].items()):
                kinds = ", ".join(k.replace("_", " ") for k in config["categories"][category])
                rows.append(
                    PolicyRow(
                        f"C{len(rows) + 1:02d}",
                        "cell",
                        group,
                        does,
                        purpose,
                        meanings[purpose],
                        f"category {category}: {kinds}",
                        str(level),
                        str(cell["why"]),
                    )
                )
    for n, rule in enumerate(REACH_RULES, start=1):
        rows.append(PolicyRow(f"R{n:02d}", "rule", "", "", "", "", rule, "rule", ""))
    return rows


def _write_csv(path: Path, columns: Sequence[str], rows: Sequence[Mapping[str, str]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=columns, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def _read_csv(path: Path) -> dict[str, dict[str, str]]:
    with path.open(encoding="utf-8", newline="") as f:
        return {row["ref"]: row for row in csv.DictReader(f)}


def write_phase_1(
    items: Sequence[AuditItem], policy: Sequence[PolicyRow], declared: Sequence[Reader], out: Path
) -> list[Path]:
    """Every reader's blind sheets, the context files and readers.json; the label sheets."""
    check_out_dir(out)
    sheets = [out / "phase1" / f"{r.name}.csv" for r in declared]
    existing = [str(p) for p in sheets if p.exists()]
    if existing:
        raise FileExistsError(f"sheets exist and may be filled: {existing}")
    (out / "context").mkdir(parents=True, exist_ok=True)
    for item in items:
        (out / item.context).write_text(item.context_text, encoding="utf-8", newline="\n")
    policy_blank = [
        {
            "ref": r.ref,
            "kind": r.kind,
            "group": r.group,
            "group_does": r.group_does,
            "purpose": r.purpose,
            "purpose_means": r.purpose_means,
            "statement": r.statement,
            "answer": "",
            "comment": "",
        }
        for r in policy
    ]
    for reader, path in zip(declared, sheets, strict=True):
        rows = [
            {
                c: (i.ref if c == "ref" else i.context if c == "context" else "")
                for c in reader.columns
            }
            for i in items
        ]
        _write_csv(path, reader.columns, rows)
        _write_csv(out / "phase1" / f"{reader.name}-policy.csv", POLICY_COLUMNS, policy_blank)
    record = {
        "readers": [
            {
                "name": r.name,
                "kind": r.kind,
                "declared": r.describe(),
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


def _phase_1(
    out: Path, reader: Reader, items: Sequence[AuditItem], policy: Sequence[PolicyRow]
) -> tuple[dict[str, dict[str, str]], dict[str, str]]:
    """A reader's filled phase-1 rows; refuses sheets that are not complete."""
    path = out / "phase1" / f"{reader.name}.csv"
    ppath = out / "phase1" / f"{reader.name}-policy.csv"
    for p in (path, ppath):
        if not p.exists():
            raise ValueError(f"phase 1 is not complete: {p} is missing")
    rows = _read_csv(path)
    refs = [i.ref for i in items]
    if sorted(rows) != sorted(refs):
        raise ValueError(f"phase 1 is not complete: {path.name} holds other items than the draw")
    needed = ["label", "proposed_label"] if reader.kind == "model-proposed" else ["label"]
    bad = [
        f"{r} {c}"
        for r in refs
        for c in needed
        if (rows[r].get(c) or "").strip().lower() not in LEVELS
    ]
    prow = _read_csv(ppath)
    for r in policy:
        allowed = YES_NO if r.kind == "rule" else LEVELS
        if (prow.get(r.ref, {}).get("answer") or "").strip().lower() not in allowed:
            bad.append(f"{r.ref} answer")
    if bad:
        raise ValueError(f"phase 1 is not complete: {reader.name}: {bad[:5]}")
    labels = {r: {c: (rows[r].get(c) or "").strip().lower() for c in needed} for r in refs}
    answers = {r.ref: (prow[r.ref]["answer"] or "").strip().lower() for r in policy}
    return labels, answers


def _hashes(out: Path, name: str) -> dict[str, str]:
    files = [out / "phase1" / f"{name}.csv", out / "phase1" / f"{name}-policy.csv"]
    return {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in files}


def _blank(out: Path, name: str) -> bool:
    """Whether a reader's phase-1 sheets are missing, or drawn and left wholly blank."""
    for path, column in (
        (out / "phase1" / f"{name}.csv", "label"),
        (out / "phase1" / f"{name}-policy.csv", "answer"),
    ):
        if path.exists() and any((r.get(column) or "").strip() for r in _read_csv(path).values()):
            return False
    return True


APPROVALS = "approved.json"


def approve_proposals(
    items: Sequence[AuditItem],
    policy: Sequence[PolicyRow],
    declared: Sequence[Reader],
    name: str,
    out: Path,
) -> list[Path]:
    """Fill a member's phase-1 sheets from the model reader's proposals, on that member's
    recorded word over the whole of them; nothing is written unless every proposal is there."""
    check_out_dir(out)
    reader = _reader(declared, name)
    if reader.approval is None:
        raise ValueError(f"{name}: the config records no approval of proposals in their words")
    if not _blank(out, name):
        raise FileExistsError(f"{name}'s phase-1 sheets hold answers: never overwritten")
    proposals = (out / "proposed" / "labels.csv", out / "proposed" / "policy.csv")
    labels, answers = (_read_csv(p) for p in proposals)
    proposed = {i.ref: (labels.get(i.ref, {}).get("proposed_label") or "").strip() for i in items}
    bad = [ref for ref, v in proposed.items() if v not in LEVELS]
    given = {r.ref: (answers.get(r.ref, {}).get("proposed_answer") or "").strip() for r in policy}
    bad += [r.ref for r in policy if given[r.ref] not in (YES_NO if r.kind == "rule" else LEVELS)]
    if bad:
        raise ValueError(f"no proposal in the vocabulary for {bad[:5]}: nothing was filled")
    note = f"approved as proposed, with the whole sheet, {reader.approval['date']}"
    sheet, psheet = out / "phase1" / f"{name}.csv", out / "phase1" / f"{name}-policy.csv"
    rows, prows = _read_csv(sheet), _read_csv(psheet)
    for ref, value in proposed.items():
        rows[ref] |= {"proposed_label": value, "label": value, "reviewer_comment": note}
    for ref, value in given.items():
        prows[ref] |= {"answer": value, "comment": note}
    _write_csv(sheet, reader.columns, list(rows.values()))
    _write_csv(psheet, POLICY_COLUMNS, list(prows.values()))
    path = out / APPROVALS
    record = dict(json.loads(path.read_text(encoding="utf-8"))) if path.exists() else {}
    record[name] = {
        **reader.approval,
        "how": reader.describe(),
        "model": reader.model,
        "items": len(proposed) + len(given),
        "sha256": {
            p.relative_to(out).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
            for p in (*proposals, sheet, psheet)
        },
    }
    path.write_text(
        json.dumps(record, indent=2, sort_keys=True) + "\n", encoding="utf-8", newline="\n"
    )
    return [sheet, psheet, path]


# The record of issue sits in the kit's root, apart from each reader's folder.
ISSUED = "issued.json"


def _issued(out: Path) -> dict[str, Any]:
    path = out / ISSUED
    return dict(json.loads(path.read_text(encoding="utf-8"))) if path.exists() else {}


def write_phase_2(
    items: Sequence[AuditItem],
    policy: Sequence[PolicyRow],
    declared: Sequence[Reader],
    name: str,
    out: Path,
) -> list[Path]:
    """One reader's key sheets in their own folder, refused until their phase 1 is complete."""
    check_out_dir(out)
    reader = _reader(declared, name)
    _phase_1(out, reader, items, policy)
    folder = out / "phase2" / name
    keys, pkeys = folder / "keys.csv", folder / "policy-keys.csv"
    record = _issued(out)
    existing = [str(p) for p in (keys, pkeys) if p.exists()]
    if existing or name in record:
        raise FileExistsError(f"phase 2 was already issued to {name}: {existing}")
    _write_csv(
        keys,
        KEY_COLUMNS,
        [
            {
                "ref": i.ref,
                "constructed_label": i.level,
                "rule": i.rule,
                "rule_text": i.rule_text,
                "agree": "",
                "comment": "",
            }
            for i in items
        ],
    )
    _write_csv(
        pkeys,
        POLICY_KEY_COLUMNS,
        [
            {
                "ref": r.ref,
                "kind": r.kind,
                "constructed": r.level,
                "why": r.why,
                "agree": "",
                "comment": "",
            }
            for r in policy
        ],
    )
    record[name] = {"phase1_sha256": _hashes(out, name)}
    (out / ISSUED).write_text(
        json.dumps(record, indent=2, sort_keys=True) + "\n", encoding="utf-8", newline="\n"
    )
    return [keys, pkeys]


def _agree(path: Path, refs: Sequence[str]) -> list[str]:
    rows = _read_csv(path)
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


def _against(given: Sequence[str], truth: Sequence[str]) -> dict[str, int]:
    """How many answers differ from the benchmark's, and which way: lower is less restricted."""
    lower = sum(1 for x, y in zip(given, truth, strict=True) if RANK[x] < RANK[y])
    higher = sum(1 for x, y in zip(given, truth, strict=True) if RANK[x] > RANK[y])
    return {"differ": lower + higher, "reader_lower": lower, "reader_higher": higher}


def _wording(declared: Sequence[Reader], present: Sequence[str]) -> str:
    """What a document may say of the audit, from the sheets that are in."""
    found = [r for r in declared if r.name in present]
    if len(found) == 1 and found[0].approval is not None:
        return (
            "audited by a model reader whose proposals one member approved as they stand, "
            "with no item-by-item review stated"
        )
    made = "; ".join(f"{r.name}: {r.describe()}" for r in found)
    return f"{len(found)} of {len(declared)} readers' sheets are in ({made})"


def agreement(
    items: Sequence[AuditItem],
    policy: Sequence[PolicyRow],
    declared: Sequence[Reader],
    out: Path,
    quorum: int = 2,
    *,
    standing: bool = False,
) -> dict[str, Any]:
    """Each reader against the constructed labels and cells, members apart, per rule, phase 2.

    With `standing`, on the readers whose sheets are in, the others named as missing."""
    everyone = list(declared)
    missing = [r.name for r in everyone if standing and _blank(out, r.name)]
    declared = [r for r in everyone if r.name not in missing]
    if not declared:
        raise ValueError("no reader's phase-1 sheets are in")
    refs = [i.ref for i in items]
    truth = [i.level for i in items]
    cells = [r for r in policy if r.kind == "cell"]
    rules = [r for r in policy if r.kind == "rule"]
    labels: dict[str, list[str]] = {}
    report_readers: dict[str, Any] = {}
    policy_report: dict[str, Any] = {"cells": {}, "rules": {}}
    agree_by_reader: dict[str, list[str]] = {}
    for r in declared:
        rows, answers = _phase_1(out, r, items, policy)
        # Every reader named in the record of issue is checked, keys file or not, so reading
        # the keys, deleting them and changing phase 1 does not pass.
        record = _issued(out)
        if (out / "phase2" / r.name / "keys.csv").exists() and r.name not in record:
            raise ValueError(f"{r.name}: key sheets exist with no record of issue")
        if r.name in record and record[r.name]["phase1_sha256"] != _hashes(out, r.name):
            raise ValueError(f"{r.name}: a phase-1 sheet changed after phase 2 was issued")
        labels[r.name] = [rows[ref]["label"] for ref in refs]
        agreements = sum(1 for x, y in zip(labels[r.name], truth, strict=True) if x == y)
        entry: dict[str, Any] = {
            "kind": r.kind,
            "declared": r.describe(),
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
        keys = out / "phase2" / r.name / "keys.csv"
        if keys.exists():
            agree = _agree(keys, refs)
            entry["phase_2"] = {"yes": agree.count("yes"), "no": agree.count("no")}
            agree_by_reader[r.name] = agree
        report_readers[r.name] = entry
        by_category: dict[str, Any] = {}
        for category in sorted({c.category for c in cells}):
            mine = [c for c in cells if c.category == category]
            by_category[category] = {
                "cells": len(mine),
                **_against([answers[c.ref] for c in mine], [c.level for c in mine]),
            }
        against = _against([answers[c.ref] for c in cells], [c.level for c in cells])
        policy_report["cells"][r.name] = {
            "agreements": len(cells) - against["differ"],
            "of": len(cells),
            **against,
            "differ": [c.ref for c in cells if answers[c.ref] != c.level],
            "by_category": by_category,
        }
        policy_report["rules"][r.name] = {
            "yes": sum(1 for c in rules if answers[c.ref] == "yes"),
            "of": len(rules),
        }
    members = [r.name for r in declared if r.kind == "member"]
    between: dict[str, Any] = {"names": members}
    if len(members) >= 2:
        columns = [labels[m] for m in members]
        split = sum(1 for k in range(len(refs)) if len({c[k] for c in columns}) > 1)
        between.update(
            {
                "disagreements": split,
                "rate": split / len(refs),
                "fleiss_kappa": fleiss_kappa(columns) if len(members) >= 3 else None,
                "pairs": {
                    f"{a}/{b}": _pair(labels[a], labels[b]) for a, b in combinations(members, 2)
                },
            }
        )
    per_rule: dict[str, Any] = {}
    for rule in sorted({i.rule for i in items}):
        idx = [k for k, i in enumerate(items) if i.rule == rule]
        per_rule[rule] = {
            "items": len(idx),
            "members_disagree": sum(1 for k in idx if len({labels[m][k] for m in members}) > 1),
            "members_against_constructed": {
                m: sum(1 for k in idx if labels[m][k] != truth[k]) for m in members
            },
            "against_constructed": {
                name: _against([given[k] for k in idx], [truth[k] for k in idx])
                for name, given in labels.items()
            },
        }
    phase_2: dict[str, Any] | None = None
    if members and all(m in agree_by_reader for m in members):
        no = Counter(
            refs[k] for m in members for k, v in enumerate(agree_by_reader[m]) if v == "no"
        )
        rejected = [ref for ref in refs if no[ref] >= quorum]
        phase_2 = {"reject_quorum": quorum, "rejected": rejected, "count": len(rejected)}
    return {
        "items": len(refs),
        "effective_sample": len(per_rule),
        "complete": not missing,
        "present": [r.name for r in declared],
        "missing": missing,
        "wording": _wording(everyone, [r.name for r in declared]),
        "readers": report_readers,
        "members": between,
        "per_rule": per_rule,
        "policy": policy_report,
        "phase_2": phase_2,
        "phase_2_note": None
        if any(r.name in agree_by_reader for r in declared if r.kind != "model")
        else PHASE_2_NOT_DONE,
        "note": "A label is a function of its rule, so the effective sample is the number of "
        "rules. Model readers are reported apart and never count towards a rejection.",
    }


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--phase", choices=("1", "2", "approve", "agreement"), default="1")
    parser.add_argument("--reader", help="phase 2 and approve: the reader whose sheets to write")
    parser.add_argument(
        "--standing",
        action="store_true",
        help="agreement: report on the sheets that are in when some readers' are missing or blank",
    )
    parser.add_argument("--out", type=Path)
    args = parser.parse_args(argv)
    config = load_config(args.config)
    out = args.out if args.out is not None else REPO / str(config["out"])
    declared = readers(config)
    bench_config = load_config(REPO / str(config["bench"]))
    bench = build(bench_config)
    items = draw(bench, int(config["per_rule"]), int(config["seed"]))
    policy = policy_rows(bench, bench_config)
    written: list[Path]
    if args.phase == "1":
        written = write_phase_1(items, policy, declared, out)
    elif args.phase == "2":
        if not args.reader:
            parser.error("--phase 2 needs --reader")
        written = write_phase_2(items, policy, declared, str(args.reader), out)
    elif args.phase == "approve":
        if not args.reader:
            parser.error("--phase approve needs --reader")
        written = approve_proposals(items, policy, declared, str(args.reader), out)
    else:
        check_out_dir(out)
        written = [out / "agreement.json"]
        quorum = int(config["reject_quorum"])
        report = agreement(items, policy, declared, out, quorum, standing=bool(args.standing))
        write_result(written[0], report)
        for name, r in report["readers"].items():
            label, cell = r["against_constructed"], report["policy"]["cells"][name]
            print(
                f"team-memory-audit: {name}: {r['declared']}: {label['agreements']} of "
                f"{report['items']} labels and {cell['agreements']} of {cell['of']} cells as the "
                "benchmark has them"
            )
        print(f"team-memory-audit: {report['wording']}; not in: {report['missing'] or 'none'}")
        if report["phase_2_note"]:
            print(f"team-memory-audit: {report['phase_2_note']}")
    for path in written:
        print(f"team-memory-audit: wrote {path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
