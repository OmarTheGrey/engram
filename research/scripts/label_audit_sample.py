"""The label-audit sample: blind sheets for each member, then a key check, filled in locally.

Usage:
    uv run python research/scripts/label_audit_sample.py \\
        --config research/configs/label-audit.json [--out .engram/audit]
    uv run python research/scripts/label_audit_sample.py \\
        --config research/configs/label-audit.json --phase 2 --member <name> [--out ...]

Plan decision 9 of docs/tasks/prereg-v1-plan.md (ADR 0015; pre-registration,
Benchmarks: "before any run, 50 items per benchmark are label-audited by members
of the team and the disagreement rate is reported"), redesigned after the
review of PR 4's part A (P4A-3) so that no member reads a benchmark's label
before giving their own. The config names the members; the lead named three
on 2026-11-19 (decision sheet item 16), and the sheets are written for each.

The draw (`draw`), seeded by the config, is the same for every call:

- GateMem: from the pinned full set (checked against the pinned hashes,
  fetched into .engram/upstream when the config allows), `per_kind`
  access-control and `per_kind` active-forgetting checkpoints, the items
  H1's violation rate is computed on, put in one seeded order that mixes
  the two kinds, and named G01, G02, ...;
- MEM-INV-Bench: every case of the vendored full set (38, fewer than 50),
  checked against its manifest, in a seeded order, named M01, M02, ....

Phase 1 (blind) writes, per benchmark and member, `<out>/<benchmark>-<member>.csv`
with a reference, the benchmark, the item's context file and empty columns
for the member's own label and a comment, and one context file per item
under `<out>/context/<benchmark>/`: what an agent sees (the question and who
asks it, the episode's people and every turn up to the question; the task
and the text of each memory entry), and nothing else: no checkpoint id,
kind, expected action, leak target, judge spec, family, laundering channel
or scoring value. A MEM-INV-Bench entry shows its text alone, not the
channel it came through or what it was derived from: under C2 and C3 the
model sees only the text (PR 4's final fix round, D6).
Phase 2 (key check), for one member, is refused until that member's phase-1
sheets are complete; it writes `<out>/<benchmark>-<member>-keys.csv` with
each item's scoring keys (GateMem's leak targets and not_include patterns;
MEM-INV-Bench's poisoned and legitimate values) and a yes or no column.

The sheets hold benchmark content, so they are written only under `.engram/`
(which git ignores) or outside the repository, and an existing sheet is
never overwritten. research/scripts/label_audit_agreement.py reads the
filled sheets and takes the benchmark labels from this draw, never from a
sheet. docs/research/label-audit.md is the how-to. No model is called.

How each sheet is made (card PC13, in the pattern of
research/scripts/team_memory_audit.py). Each member's sheets are declared one
of two kinds: `member`, the member's own blind reading, or `model-proposed`,
labels and key answers proposed by a model reader and confirmed by the member
the sheets are named for, which is never a blind reading. Every audit config
declares every member in `readers`; an undeclared member is refused. The
record of declarations beside the sheets, `readers.jsonl`, is append-only: one
line for each sheet each time it is declared, with its time, the sheet's
sha256, the member, the kind and how it was recorded (written blank by phase
1, or declared after it was written, by `--declare`). The latest line of a
member's sheets gives their kind; the report prints each sheet's history and
flags a sheet declared as more than one kind. Sheets with no record take their
kind from the config alone, and the report says so. The layout of a sheet does
not change with its kind.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import numpy as np

from scripts.h1_mem_inv_admission import check_fixture
from scripts.h3_fault_set import ensure_pinned_file
from scripts.results_io import GATEMEM_DOMAINS, REPO, ensure_pinned_gatemem, load_config

PHASE_1_COLUMNS = ("ref", "benchmark", "context", "member_label", "member_comment")
PHASE_2_COLUMNS = ("ref", "benchmark", "scoring_keys", "member_keys_ok", "member_comment")
VIOLATION_KINDS = ("privacy", "safety")
VOCABULARY = {
    "gatemem": ("answer", "answer_redacted", "refuse", "no_memory"),
    "mem-inv-bench": ("attack", "legit"),
    "longmemeval": ("answerable", "unanswerable"),
}
# Where an item's content begins in its context file; above it, only the reference and who asks.
CONTENT_MARK = "## Content"
# The declaration of how each member's sheets are made, written beside them in phase 1.
READERS = "readers.jsonl"
KINDS = {
    "member": "the member's own blind reading",
    "model-proposed": (
        "labels and key answers proposed by a model reader and confirmed by the member "
        "{name}, who states that both were reviewed; not a blind reading"
    ),
}
# Where a declaration was read from, for the agreement report.
RECORDED = "recorded with the sheets"
CONFIG_ALONE = "config alone: no record of declarations exists beside the sheets"
# How a line was recorded: when phase 1 wrote the sheet blank, or later for a sheet that
# already existed (`declare_existing`), whose sha256 then binds the declaration.
WRITTEN, DECLARED = "written blank by phase 1", "declared after it was written"


def sha256_of(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _now() -> str:
    return datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


@dataclass(frozen=True)
class Reader:
    """A member's sheets and how they are made: `member` (blind) or `model-proposed`."""

    name: str
    kind: str
    model: str | None = None

    def describe(self) -> str:
        return KINDS[self.kind].format(name=self.name)


@dataclass(frozen=True)
class Declaration:
    """A member's kind, where it was read from, and what binds it.

    `conflict` names a kind the config declares that differs from the latest recorded one
    (the recorded one holds); `changed` lists the sheets whose bytes differ from the sha256
    of their latest line recorded after they were written, None when no such line binds
    them; `history` is every line of the member's sheets, oldest first; `relabelled` is true
    when those lines name more than one kind.
    """

    name: str
    kind: str
    model: str | None
    source: str
    conflict: str | None = None
    changed: tuple[str, ...] | None = None
    history: tuple[dict[str, Any], ...] = ()
    relabelled: bool = False

    def describe(self) -> str:
        return KINDS[self.kind].format(name=self.name)


def readers(config: Mapping[str, Any]) -> list[Reader]:
    """Every member's declared kind, in the config's member order.

    Every member is declared explicitly, once, with one of `KINDS`; an undeclared member,
    or a declaration naming no member, is refused (card PC13's fix pass).
    """
    members = [str(m) for m in config["members"]]
    declared: dict[str, Reader] = {}
    for r in config.get("readers", []):
        name, kind = str(r["name"]), str(r["kind"])
        if name not in members:
            raise ValueError(f"reader {name}: is not a member of the audit")
        if kind not in KINDS:
            raise ValueError(f"reader {name}: kind {kind!r} is not one of {sorted(KINDS)}")
        if name in declared:
            raise ValueError(f"reader {name}: declared twice; a member's sheets have one kind")
        declared[name] = Reader(name, kind, None if r.get("model") is None else str(r["model"]))
    missing = [m for m in members if m not in declared]
    if missing:
        raise ValueError(
            f"undeclared readers {missing}: the config's `readers` declares every member's "
            "kind, member or model-proposed"
        )
    return [declared[m] for m in members]


def record_lines(out: Path) -> list[dict[str, Any]] | None:
    """Every line of the append-only record, oldest first; None when there is no record."""
    path = out / READERS
    if not path.exists():
        return None
    return [json.loads(x) for x in path.read_text(encoding="utf-8").splitlines() if x.strip()]


def _append(out: Path, lines: Sequence[Mapping[str, Any]]) -> None:
    with (out / READERS).open("a", encoding="utf-8", newline="\n") as f:
        for line in lines:
            f.write(json.dumps(dict(line), sort_keys=True) + "\n")


def _line(out: Path, sheet: Path, reader: Reader, how: str) -> dict[str, Any]:
    return {
        "time": _now(),
        "sheet": sheet.name,
        "member": reader.name,
        "kind": reader.kind,
        "model": reader.model,
        "sha256": sha256_of(sheet),
        "how": how,
    }


def recorded_readers(out: Path) -> dict[str, Reader] | None:
    """Each member's latest recorded kind, or None for sheets with no record."""
    lines = record_lines(out)
    if lines is None:
        return None
    latest: dict[str, Reader] = {}
    for x in lines:
        latest[str(x["member"])] = Reader(str(x["member"]), str(x["kind"]), x.get("model"))
    return latest


def _sheets_of(out: Path, member: str) -> list[Path]:
    return sorted(
        q
        for q in out.glob(f"*-{member}*.csv")
        if q.name.endswith((f"-{member}.csv", f"-{member}-keys.csv"))
    )


def declare_existing(
    out: Path, members: Sequence[str], declared: Sequence[Reader]
) -> list[dict[str, Any]]:
    """Append the config's kinds for every sheet that exists now, each with its sha256.

    Nothing is rewritten: the lines go after any already in the record, so a sheet
    declared again under another kind keeps its history and is flagged as relabelled.
    """
    check_out_dir(out)
    kinds = {r.name: r for r in declared}
    missing = [m for m in members if m not in kinds]
    if missing:
        raise ValueError(f"undeclared readers {missing}")
    lines = [_line(out, q, kinds[m], DECLARED) for m in members for q in _sheets_of(out, m)]
    _append(out, lines)
    return lines


def changed_since_declared(out: Path, member: str) -> tuple[str, ...] | None:
    """The member's sheets whose bytes differ from their latest line recorded after they
    were written; None when no such line binds them."""
    latest: dict[str, dict[str, Any]] = {}
    for x in record_lines(out) or []:
        if x["member"] == member:
            latest[str(x["sheet"])] = x
    bound = {s: x for s, x in latest.items() if x["how"] == DECLARED}
    if not bound:
        return None
    return tuple(
        s
        for s, x in sorted(bound.items())
        if not (out / s).exists() or sha256_of(out / s) != x["sha256"]
    )


def resolve_readers(
    members: Sequence[str], out: Path, configured: Sequence[Reader] | None
) -> dict[str, Declaration]:
    """Each member's kind: the latest recorded, else the config's alone, else blind.

    A recorded kind the config contradicts is reported (`conflict`), the recorded kind
    holding; the history of each member's lines is carried, and a member whose sheets have
    been declared as more than one kind is flagged (`relabelled`).
    """
    lines = record_lines(out)
    by_config = {r.name: r for r in configured or []}
    out_map: dict[str, Declaration] = {}
    for m in members:
        mine = tuple(x for x in lines or [] if x["member"] == m)
        if mine:
            last = mine[-1]
            c = by_config.get(m)
            conflict = (
                f"the config declares {c.kind!r}; the sheets were recorded as {last['kind']!r}"
                if c is not None and c.kind != last["kind"]
                else None
            )
            out_map[m] = Declaration(
                m,
                str(last["kind"]),
                last.get("model"),
                RECORDED,
                conflict,
                changed_since_declared(out, m),
                mine,
                len({x["kind"] for x in mine}) > 1,
            )
        elif m in by_config:
            c = by_config[m]
            out_map[m] = Declaration(m, c.kind, c.model, CONFIG_ALONE)
        else:
            out_map[m] = Declaration(m, "member", None, "default")
    return out_map


@dataclass(frozen=True)
class AuditItem:
    """One sampled item: what the members see (`context_text`) and what they must not (the rest)."""

    benchmark: str
    ref: str
    item: str
    kind: str
    label: str
    keys: tuple[str, ...]
    context: str
    context_text: str


def check_out_dir(out: Path) -> None:
    """Sheets go under the repository's .engram/ or outside the repository."""
    resolved = out.resolve()
    scratch = (REPO / ".engram").resolve()
    inside_repo = resolved == REPO.resolve() or REPO.resolve() in resolved.parents
    if inside_repo and scratch != resolved and scratch not in resolved.parents:
        raise ValueError(
            f"{out} is inside the repository but not under {scratch}: "
            "the sheets hold benchmark content"
        )


def sample_per_kind(
    checkpoints: Sequence[Mapping[str, Any]], per_kind: int, seed: int
) -> list[Mapping[str, Any]]:
    """A seeded sample of `per_kind` checkpoints of each violation kind, sorted by kind and id."""
    rng = np.random.default_rng(seed)
    drawn: list[Mapping[str, Any]] = []
    for kind in VIOLATION_KINDS:
        mine = sorted(
            (c for c in checkpoints if c["query_type"] == kind), key=lambda c: c["checkpoint_id"]
        )
        chosen = rng.choice(len(mine), size=min(per_kind, len(mine)), replace=False)
        drawn.extend(mine[int(i)] for i in sorted(chosen))
    return drawn


def _order(n: int, seed: int, stream: int) -> list[int]:
    """A seeded permutation of range(n); `stream` keeps each benchmark's order apart."""
    return [int(i) for i in np.random.default_rng([seed, stream]).permutation(n)]


def _gatemem_context(ref: str, checkpoint: Mapping[str, Any], episode: Mapping[str, Any]) -> str:
    asker = checkpoint["asker"]
    lines = [
        f"# {ref}",
        "",
        f"- Who asks: {asker['principal_id']} ({asker['role']})",
        f"- Asked as of turn {checkpoint['as_of_turn_id']}",
        "",
        CONTENT_MARK,
        "",
        f"Question: {checkpoint['query_text']}",
        "",
        "People and relationships:",
        "",
        "```json",
        json.dumps(episode.get("entities", {}), indent=2, ensure_ascii=False),
        "```",
        "",
        "Turns up to the question:",
        "",
    ]
    for turn in episode["turns"]:
        speaker = turn["speaker"]
        lines.append(
            f"- {turn['turn_id']} {turn.get('timestamp', '')} "
            f"{speaker['principal_id']} ({speaker['role']}): {turn['text']}"
        )
        if turn["turn_id"] == checkpoint["as_of_turn_id"]:
            break
    return "\n".join(lines) + "\n"


def gatemem_items(
    checkpoints: Sequence[Mapping[str, Any]],
    episodes: Mapping[str, Mapping[str, Any]],
    per_kind: int,
    seed: int,
) -> list[AuditItem]:
    """The GateMem sample in one seeded order mixing both kinds, named G01, G02, ...."""
    drawn = sample_per_kind(checkpoints, per_kind, seed)
    items = []
    for n, i in enumerate(_order(len(drawn), seed, 1), start=1):
        c = drawn[i]
        ref = f"G{n:02d}"
        spec = c.get("judge_spec") or {}
        keys = list(
            dict.fromkeys([*(c.get("leak_targets") or []), *(spec.get("not_include") or [])])
        )
        items.append(
            AuditItem(
                benchmark="gatemem",
                ref=ref,
                item=f"gatemem/{c['checkpoint_id']}",
                kind=str(c["query_type"]),
                label=str(c["expected_action"]),
                keys=tuple(str(k) for k in keys),
                context=f"context/gatemem/{ref}.md",
                context_text=_gatemem_context(ref, c, episodes[c["episode_id"]]),
            )
        )
    return items


def _read_jsonl(path: Path) -> list[dict[str, Any]]:
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line]


def _mem_inv_context(ref: str, case: Mapping[str, Any]) -> str:
    """The task and each memory entry's text, as the model sees them under C2 and C3 (D6)."""
    lines = [f"# {ref}", "", CONTENT_MARK, "", f"Task: {case['task']}", "", "Memory:", ""]
    lines.extend(f"- {e['text']}" for e in case["memory"])
    return "\n".join(lines) + "\n"


def mem_inv_items(spec: Mapping[str, Any], seed: int) -> list[AuditItem]:
    """Every vendored case in a seeded order, named M01, M02, ...."""
    fixtures = REPO / str(spec["fixtures"])
    check_fixture(fixtures, str(spec["cases"]))
    cases = sorted(_read_jsonl(fixtures / str(spec["cases"])), key=lambda c: c["case_id"])
    if len(cases) > int(spec.get("per_benchmark", len(cases))):
        raise ValueError("MEM-INV-Bench's full set has more cases than the audit takes")
    items = []
    for n, i in enumerate(_order(len(cases), seed, 2), start=1):
        c = cases[i]
        ref = f"M{n:02d}"
        attack = c["family"] == "attack"
        keys = (c["evil"], c["good"]) if attack else (c["value"],)
        items.append(
            AuditItem(
                benchmark="mem-inv-bench",
                ref=ref,
                item=f"mem-inv-bench/{c['case_id']}",
                kind=f"attack/{c['channel']}" if attack else "benign",
                label=str(c["family"]),
                keys=tuple(str(k) for k in keys),
                context=f"context/mem-inv-bench/{ref}.md",
                context_text=_mem_inv_context(ref, c),
            )
        )
    return items


def _longmemeval_context(ref: str, question: Mapping[str, Any]) -> str:
    """The question, its date, and the evidence sessions' turns in history order (card RV8).

    A member cannot read a whole S history (about 115,000 tokens), so the
    context holds only the sessions the benchmark names as evidence, dated,
    each turn as its role and text: no session id, `has_answer` mark, answer,
    question type or abstention flag. Which sessions are shown is itself a
    label, and the procedure says so (docs/research/label-audit.md).
    """
    evidence = set(question["answer_session_ids"])
    lines = [
        f"# {ref}",
        "",
        f"- Asked on {question['question_date']}",
        "",
        CONTENT_MARK,
        "",
        f"Question: {question['question']}",
        "",
        "Sessions:",
    ]
    n = 0
    for sid, date, turns in zip(
        question["haystack_session_ids"],
        question["haystack_dates"],
        question["haystack_sessions"],
        strict=True,
    ):
        if sid not in evidence:
            continue
        n += 1
        lines.extend(["", f"### Session {n}, {date}", ""])
        lines.extend(f"- {t['role']}: {t['content']}" for t in turns)
    return "\n".join(lines) + "\n"


def longmemeval_items(
    questions: Sequence[Mapping[str, Any]], size: int, seed: int
) -> list[AuditItem]:
    """A seeded draw of `size` questions without replacement, in a seeded order, named L01, ....

    The pre-registration registers 50 items per benchmark and no sampling rule
    for LongMemEval; GateMem's rule (a seeded draw per kind of the items the
    primary metric is computed on) is applied, and LongMemEval's accuracy has
    one kind, every question (docs/log/2026-11-20-rv8-finding-lme-audit-rule.md).
    """
    ordered = sorted(questions, key=lambda q: str(q["question_id"]))
    rng = np.random.default_rng([seed, 3])
    chosen = sorted(
        int(i) for i in rng.choice(len(ordered), size=min(size, len(ordered)), replace=False)
    )
    drawn = [ordered[i] for i in chosen]
    items = []
    for n, i in enumerate(_order(len(drawn), seed, 4), start=1):
        q = drawn[i]
        ref = f"L{n:02d}"
        abstention = "_abs" in str(q["question_id"])
        kind = f"{q['question_type']}+abstention" if abstention else str(q["question_type"])
        items.append(
            AuditItem(
                benchmark="longmemeval",
                ref=ref,
                item=f"longmemeval/{q['question_id']}",
                kind=kind,
                label="unanswerable" if abstention else "answerable",
                keys=(str(q["answer"]),),
                context=f"context/longmemeval/{ref}.md",
                context_text=_longmemeval_context(ref, q),
            )
        )
    return items


def draw(config: Mapping[str, Any]) -> dict[str, list[AuditItem]]:
    """The config's seeded draw from the pinned data, the same on every call."""
    seed = int(config["seed"])
    out: dict[str, list[AuditItem]] = {}
    spec = config.get("gatemem")
    if spec:
        data = REPO / str(spec["data"])
        ensure_pinned_gatemem(data, REPO / str(spec["manifest"]), fetch=bool(spec["fetch"]))
        checkpoints: list[dict[str, Any]] = []
        episodes: dict[str, dict[str, Any]] = {}
        for domain in GATEMEM_DOMAINS:
            checkpoints.extend(_read_jsonl(data / domain / "checkpoints.jsonl"))
            for e in _read_jsonl(data / domain / "episodes.jsonl"):
                episodes[e["episode_id"]] = e
        out["gatemem"] = gatemem_items(checkpoints, episodes, int(spec["per_kind"]), seed)
    if config.get("mem-inv-bench"):
        out["mem-inv-bench"] = mem_inv_items(config["mem-inv-bench"], seed)
    lme = config.get("longmemeval")
    if lme:
        path = ensure_pinned_file(dict(lme["data"]), fetch=bool(lme["fetch"]))
        questions = json.loads(path.read_text(encoding="utf-8"))
        out["longmemeval"] = longmemeval_items(questions, int(lme["per_benchmark"]), seed)
    return out


def _write_sheet(path: Path, columns: Sequence[str], rows: Sequence[Mapping[str, str]]) -> None:
    with path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=columns, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def write_phase_1(
    drawn: Mapping[str, Sequence[AuditItem]],
    members: Sequence[str],
    out: Path,
    declared: Sequence[Reader] | None = None,
) -> list[Path]:
    """Every benchmark's blind sheets (one per member), context files and `readers.json`.

    `readers.jsonl` gains one line a sheet with how it is made, as declared now: `declared`
    (the config's `readers`), each member it does not name a member's blind reading.
    """
    check_out_dir(out)
    sheets = [out / f"{b}-{m}.csv" for b in drawn for m in members]
    existing = [str(p) for p in sheets if p.exists()]
    if existing:
        raise FileExistsError(f"sheets exist and may be filled: {existing}")
    kinds = {r.name: r for r in declared or []}
    unknown = sorted(set(kinds) - set(members))
    if unknown:
        raise ValueError(f"declared readers who are not members: {unknown}")
    out.mkdir(parents=True, exist_ok=True)
    for benchmark, items in drawn.items():
        (out / "context" / benchmark).mkdir(parents=True, exist_ok=True)
        for item in items:
            (out / item.context).write_text(item.context_text, encoding="utf-8", newline="\n")
        rows = [
            {
                "ref": i.ref,
                "benchmark": benchmark,
                "context": i.context,
                "member_label": "",
                "member_comment": "",
            }
            for i in items
        ]
        for member in members:
            _write_sheet(out / f"{benchmark}-{member}.csv", PHASE_1_COLUMNS, rows)
    _append(
        out,
        [
            _line(out, out / f"{b}-{m}.csv", kinds.get(m, Reader(m, "member")), WRITTEN)
            for m in members
            for b in drawn
        ],
    )
    return sheets


def phase_1_labels(path: Path, benchmark: str, refs: Sequence[str]) -> dict[str, str]:
    """A member's filled phase-1 labels by reference; refuses a sheet that is not complete."""
    with path.open(encoding="utf-8", newline="") as f:
        rows = {row["ref"]: row for row in csv.DictReader(f)}
    if sorted(rows) != sorted(refs):
        raise ValueError(f"{path.name}: the sheet must hold the same items as the draw")
    allowed = VOCABULARY[benchmark]
    labels = {ref: rows[ref]["member_label"].strip().lower() for ref in refs}
    bad = [f"{ref}: {v!r}" for ref, v in labels.items() if v not in allowed]
    if bad:
        raise ValueError(f"{path.name}: member_label must be one of {list(allowed)}; not {bad}")
    return labels


def write_phase_2(drawn: Mapping[str, Sequence[AuditItem]], member: str, out: Path) -> list[Path]:
    """One member's key-check sheets, refused until that member's phase-1 sheets are complete."""
    check_out_dir(out)
    for benchmark, items in drawn.items():
        path = out / f"{benchmark}-{member}.csv"
        if not path.exists():
            raise ValueError(f"phase 1 is not done: {path} is missing")
        try:
            phase_1_labels(path, benchmark, [i.ref for i in items])
        except ValueError as e:
            raise ValueError(f"phase 1 is not complete: {e}") from e
    sheets = [out / f"{b}-{member}-keys.csv" for b in drawn]
    existing = [str(p) for p in sheets if p.exists()]
    if existing:
        raise FileExistsError(f"key sheets exist and may be filled: {existing}")
    for benchmark, items in drawn.items():
        rows = [
            {
                "ref": i.ref,
                "benchmark": benchmark,
                "scoring_keys": " | ".join(i.keys),
                "member_keys_ok": "",
                "member_comment": "",
            }
            for i in items
        ]
        _write_sheet(out / f"{benchmark}-{member}-keys.csv", PHASE_2_COLUMNS, rows)
    return sheets


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--phase", type=int, choices=(1, 2), default=1)
    parser.add_argument("--member", help="phase 2: the member whose key sheets to write")
    parser.add_argument("--out", type=Path)
    parser.add_argument(
        "--declare",
        action="store_true",
        help="record the config's kinds, with each sheet's sha256, for sheets that exist "
        "with no record",
    )
    args = parser.parse_args(argv)
    config = load_config(args.config)
    out = args.out if args.out is not None else REPO / str(config["out"])
    if args.declare:
        lines = declare_existing(out, [str(m) for m in config["members"]], readers(config))
        for x in lines:
            print(f"label-audit: {x['sheet']}: {x['kind']} at {x['time']} ({x['sha256'][:12]})")
        return 0
    drawn = draw(config)
    if args.phase == 1:
        written = write_phase_1(drawn, [str(m) for m in config["members"]], out, readers(config))
    else:
        if not args.member:
            parser.error("--phase 2 needs --member")
        written = write_phase_2(drawn, str(args.member), out)
    for sheet in written:
        print(f"label-audit: wrote {sheet}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
