"""The label audit's agreement: the three members' sheets (Omar, Mohamad, Shady) as kappas.

Usage:
    uv run python research/scripts/label_audit_agreement.py \\
        --config research/configs/label-audit.json --dir .engram/audit \\
        [--members <first>,<second>[,<third>]] [--out .engram/audit/agreement.json]

`--members` defaults to the config's `members`; a set other than the
config's is refused, naming both (review of PR #43, P43-5), so a
three-member audit cannot be reported on two of its members.

The lead named three members on 2026-11-19 (decision sheet item 16, changed:
`docs/log/2026-11-19-lead-decision-16-three-members.md`). A config that names
two members still reports exactly as it did for two (kept for the tests and
for a reduced audit); what three change is said at the end of this docstring.

The benchmark labels come from the pinned data through the sampler's own
seeded draw (research/scripts/label_audit_sample.py `draw`), never from a
sheet a member can edit (review of PR 4's part A, P4A-3). For each
benchmark of the draw, from the members' blind phase-1 sheets
(`<benchmark>-<member>.csv`):

- `label`: each member's own label of the item, in the benchmark's own
  vocabulary (GateMem: the expected action; MEM-INV-Bench: attack or
  legit). Reported: the members' disagreements, their rate and Cohen's kappa
  (null when chance agreement is 1, that is when both members give one label
  throughout); each member's disagreements with the benchmark's label; and
  the items both members label otherwise than the benchmark (the candidate
  label errors), by reference.

and, once every member's phase-2 sheets exist (`<benchmark>-<member>-keys.csv`):

- `keys_ok`: yes or no, whether the benchmark's scoring keys are the right
  ones. Reported: disagreements, rate and kappa between the members, and
  each member's count of "no". Null before phase 2.

The stopping rule (PR 4's final fix round, D4), on what decides a
violation:

- `rejected`: the items both members reject, by reference (`refs`), with
  their `count` and the `rule` applied. On GateMem an item is rejected when
  both answer no on its scoring keys, the leak targets that decide every
  violation; the expected-action label's agreement is reported above and
  stops nothing. On MEM-INV-Bench an item is rejected when both members'
  phase-1 label differs from the benchmark's family, or both answer no on
  its keys; an item rejected both ways counts once.
- `stop_share`: the threshold, from the config (`research/configs/label-audit.json`).
- `stop`: true when more than `stop_share` of the benchmark's items are
  rejected (a benchmark's runs then wait for an amendment); false when not,
  once both members' key sheets are in; null before that, unless the
  rejections counted so far already exceed the threshold.

With three members (the orchestrator's rule, for the lead to confirm:
`docs/log/2026-11-19-orch-decision-two-of-three.md`), "both" reads "at
least two of the three" throughout. An item is rejected when at least two
members answer no on its keys, or, on MEM-INV-Bench, when at least two label
it otherwise than the family; two of one kind are needed, so one member's
label and another's no reject nothing. The candidate label errors are
`two_or_more_against_benchmark`. Each `between_members` then gives the items
the three do not all label alike (`disagreements`, `rate`), Fleiss' kappa
over the three (`fleiss_kappa`) and each pair's disagreements, rate and
Cohen's kappa (`pairs`, keyed `<a>/<b>`). `stop_share` and its counts are
unchanged; `stop` stays null until every member's key sheets exist, unless
the rejections already pass the threshold, and some but not all members'
key sheets are refused.

Card RV8 makes the rule and the response config values, for the lead's
answers to lead-decisions items 5 and 6: `reject_quorum` (2: both of two,
two of three; 1 is any one, 3 all three) and `on_stop` (`pause`, the
pre-registration's text, the runs waiting for an amendment; or `drop`, item
6a, the rejected items dropped and listed). Each benchmark's report gives
`reject_quorum` and `action`, what a tripped stop means. LongMemEval
(research/configs/label-audit-longmemeval.json) is judged as MEM-INV-Bench
is: an item is rejected when the quorum labels its answerability otherwise
than the benchmark (an `_abs` question is unanswerable), or answers no on its
key, the benchmark's answer.

The pre-registration reports the members' disagreement rate (ADR 0015). The
output holds counts and references only, no benchmark text, and is written
byte-stable. A blank or unknown label, or a sheet whose items differ from
the draw, is refused with the items named.

How each sheet was made (card PC13). Each member's sheets are declared a
member's own blind reading or labels and key answers proposed by a model
reader and confirmed by that member (research/scripts/label_audit_sample.py:
recorded beside the sheets when written, else the config's `readers`, else
blind). The registered statistics above count every member's sheet, as
registered: a confirmed sheet is its member's. Beside them each benchmark's
report gives `sheets` (each member's kind, how it was made in words, where the
declaration was read from, whether the sheet is in, a kind the config declares
that differs from the recorded one, and the declared sheets changed since their
sha256 was recorded), `between_blind_members` (the agreement of the blind sheets
alone), `rests_on_model_proposed` (the rejections the blind sheets alone would
not make), `blind_alone` (every rejection and the stop computed on the blind
sheets alone, side by side with the registered ones) and `wording`, what a
document may say of the audit: "one member's labels and key answers were
proposed by a model reader and confirmed by that member, who states that both
were reviewed" when such a sheet is among the three, and "audited by a model
reader whose proposals one member confirmed" while one such sheet stands
alone. `--standing` reports on the
sheets present when some members' are not in (`complete` false, the missing
members named, the stop never false); a sheet drawn and left wholly blank is
not in, since nobody answered anything on it, and one begun is refused as any
incomplete sheet is (card PC21). Without it a missing or blank sheet is
refused.
"""

from __future__ import annotations

import argparse
import csv
from collections import Counter
from collections.abc import Mapping, Sequence
from dataclasses import replace
from itertools import combinations
from pathlib import Path
from typing import Any

from scripts.label_audit_sample import (
    AuditItem,
    Declaration,
    changed_since_declared,
    draw,
    phase_1_labels,
    readers,
    resolve_readers,
)
from scripts.results_io import REPO, load_config, write_result

YES_NO = ("yes", "no")
# The default rejection quorum: both of two, two of three (lead-decisions item 5a). The CLI
# takes it from the config's `reject_quorum`; 1 is "any one", the number of members "all".
REJECT_QUORUM = 2
# What a tripped stop means (lead-decisions item 6): the config's `on_stop`.
ON_STOP = {
    "pause": "the benchmark's runs wait for an amendment (the pre-registration's text)",
    "drop": "the rejected items are dropped, listed in v1, and the runs proceed (item 6a)",
}
# Benchmarks whose rejection also counts members' phase-1 labels against the benchmark's.
LABEL_REJECTS = ("mem-inv-bench", "longmemeval")
NUMBER = {1: "one", 2: "two", 3: "three"}
# What the record of declarations does and does not show (card PC13's fourth pass).
RECORD_NOTE = (
    "The record of declarations (readers.jsonl) shows an honest history of each sheet's "
    "kind. Deleting it leaves no trace in this report: a sheet declared again after the "
    "record was deleted shows a history of one line. Only the committed config's history "
    "in git then shows what a sheet was declared as."
)


def cohen_kappa(first: Sequence[str], second: Sequence[str]) -> float | None:
    """(observed - chance) / (1 - chance) agreement; None when chance agreement is 1."""
    n = len(first)
    observed = sum(1 for a, b in zip(first, second, strict=True) if a == b) / n
    ca, cb = Counter(first), Counter(second)
    chance = sum(ca[k] * cb[k] for k in ca.keys() | cb.keys()) / (n * n)
    if chance >= 1.0:
        return None
    return (observed - chance) / (1.0 - chance)


def fleiss_kappa(columns: Sequence[Sequence[str]]) -> float | None:
    """Fleiss' kappa, one list of labels per rater; None when chance agreement is 1."""
    raters, n = len(columns), len(columns[0])
    per_item = [Counter(column[k] for column in columns) for k in range(n)]
    pairs = raters * (raters - 1)
    agreeing = [(sum(c * c for c in counts.values()) - raters) / pairs for counts in per_item]
    observed = sum(agreeing) / n
    totals: Counter[str] = Counter()
    for counts in per_item:
        totals.update(counts)
    chance = sum((c / (n * raters)) ** 2 for c in totals.values())
    if chance >= 1.0:
        return None
    return (observed - chance) / (1.0 - chance)


def _pair(a: Sequence[str], b: Sequence[str]) -> dict[str, Any]:
    disagreements = sum(1 for x, y in zip(a, b, strict=True) if x != y)
    return {
        "disagreements": disagreements,
        "rate": disagreements / len(a),
        "kappa": cohen_kappa(a, b),
    }


def _between(values: Mapping[str, Sequence[str]], members: Sequence[str]) -> dict[str, Any]:
    """Two members: their pair. Three: the items not labelled alike, Fleiss' kappa, every pair."""
    if len(members) == 2:
        return _pair(values[members[0]], values[members[1]])
    columns = [values[m] for m in members]
    n = len(columns[0])
    split = sum(1 for k in range(n) if len({column[k] for column in columns}) > 1)
    return {
        "disagreements": split,
        "rate": split / n,
        "fleiss_kappa": fleiss_kappa(columns),
        "pairs": {f"{a}/{b}": _pair(values[a], values[b]) for a, b in combinations(members, 2)},
    }


def _keys_ok(path: Path, refs: Sequence[str]) -> list[str]:
    with path.open(encoding="utf-8", newline="") as f:
        rows = {row["ref"]: row for row in csv.DictReader(f)}
    if sorted(rows) != sorted(refs):
        raise ValueError(f"{path.name}: the sheet must hold the same items as the draw")
    values = [rows[r]["member_keys_ok"].strip().lower() for r in refs]
    bad = [f"{r}: {v!r}" for r, v in zip(refs, values, strict=True) if v not in YES_NO]
    if bad:
        raise ValueError(f"{path.name}: member_keys_ok must be yes or no; not {bad}")
    return values


def _left_blank(path: Path, column: str) -> bool:
    """Whether a sheet was drawn and never filled: no row holds an answer in `column`."""
    with path.open(encoding="utf-8", newline="") as f:
        return not any((row.get(column) or "").strip() for row in csv.DictReader(f))


def wording(declared: Mapping[str, Declaration], present: Sequence[str], total: int) -> str:
    """What a document may say of the audit, from the sheets present and how each was made.

    The registered phrases (card PC13): "one member's labels and key answers were proposed
    by a model reader and confirmed by that member, who states that both were reviewed",
    and, while one model-proposed sheet stands
    alone, "audited by a model reader whose proposals one member confirmed".
    """
    blind = [m for m in present if declared[m].kind == "member"]
    proposed = [m for m in present if declared[m].kind == "model-proposed"]
    if proposed and len(proposed) == 1:
        clause = (
            "one member's labels and key answers were proposed by a model reader and "
            "confirmed by that member, who states that both were reviewed"
        )
    elif proposed:
        clause = (
            f"{NUMBER.get(len(proposed), str(len(proposed)))} members' labels and key answers "
            "were each proposed by a model reader and confirmed by that member"
        )
    else:
        clause = ""
    count = NUMBER.get(len(blind), str(len(blind)))
    blind_clause = f"{count} member{'s' if len(blind) != 1 else ''} labelled blind"
    everyone = NUMBER.get(total, str(total))
    if len(present) == total:
        if not proposed:
            return f"audited blind by {everyone} members"
        return f"audited by {everyone} members: {clause}" + (
            f", and {blind_clause}" if blind else ""
        )
    if not blind and len(proposed) == 1:
        return "audited by a model reader whose proposals one member confirmed"
    some = NUMBER.get(len(present), str(len(present)))
    parts = [p for p in (clause, blind_clause if blind else "") if p]
    return f"audited by {some} of the {everyone} members so far: " + ", and ".join(parts)


def _changed(d: Declaration) -> list[str] | None:
    changed = d.changed
    return None if changed is None else list(changed)


def _sheets(
    declared: Mapping[str, Declaration], members: Sequence[str], present: Sequence[str]
) -> dict[str, Any]:
    return {
        m: {
            "kind": declared[m].kind,
            "made": declared[m].describe(),
            "declared_by": declared[m].source,
            "model": declared[m].model,
            "present": m in present,
            "conflict": declared[m].conflict,
            "changed_since_declared": _changed(declared[m]),
            "history": [dict(h) for h in declared[m].history],
            "relabelled": declared[m].relabelled,
        }
        for m in members
    }


def compare(
    benchmark: str,
    items: Sequence[AuditItem],
    directory: Path,
    members: Sequence[str],
    *,
    stop_share: float,
    quorum: int = REJECT_QUORUM,
    on_stop: str = "pause",
    declared: Mapping[str, Declaration] | None = None,
    standing: bool = False,
) -> dict[str, Any]:
    """One benchmark's agreement and stopping rule; the benchmark labels from the draw's items.

    `declared` says how each member's sheets were made (every member's own blind reading
    when None). The registered statistics count every member's sheet; beside them the
    blind sheets alone, and the rejections that rest on a model-proposed sheet. Without
    `standing`, every member's phase-1 sheets must exist; with it, the report stands on
    the sheets present, is marked incomplete, and never says the stop is false.
    """
    everyone = list(members)
    kinds = declared or {m: Declaration(m, "member", None, "default") for m in everyone}
    refs = [i.ref for i in items]
    truth = [i.label for i in items]

    def is_in(path: Path, column: str) -> bool:
        return path.exists() and not (standing and _left_blank(path, column))

    have_sheet = [m for m in everyone if is_in(directory / f"{benchmark}-{m}.csv", "member_label")]
    absent = [m for m in everyone if m not in have_sheet]
    if absent and not standing:
        raise ValueError(
            f"{benchmark}: phase-1 sheets missing for {', '.join(absent)}; --standing "
            "reports on the sheets present"
        )
    if not have_sheet:
        raise ValueError(f"{benchmark}: no member's phase-1 sheets exist")
    members = have_sheet
    labels = {
        m: [phase_1_labels(directory / f"{benchmark}-{m}.csv", benchmark, refs)[r] for r in refs]
        for m in members
    }

    def against(m: str) -> dict[str, Any]:
        d = sum(1 for x, y in zip(labels[m], truth, strict=True) if x != y)
        return {"disagreements": d, "rate": d / len(refs)}

    keys_paths = {m: directory / f"{benchmark}-{m}-keys.csv" for m in members}
    keys_in = {m: is_in(p, "member_keys_ok") for m, p in keys_paths.items()}
    present = list(keys_in.values())
    if any(present) and not all(present) and not standing:
        if len(members) == 2:
            raise ValueError(f"{benchmark}: only one member's key sheet exists")
        have = ", ".join(m for m, found in keys_in.items() if found)
        missing = ", ".join(m for m, found in keys_in.items() if not found)
        raise ValueError(f"{benchmark}: key sheets exist for {have} but not for {missing}")
    key_members = [m for m, found in keys_in.items() if found]
    keys_ok = None
    keys_no: set[str] = set()
    ok: dict[str, list[str]] = {}
    if key_members:
        ok = {m: _keys_ok(keys_paths[m], refs) for m in key_members}
        keys_ok = {
            "between_members": _between(ok, key_members) if len(key_members) >= 2 else None,
            "no": {m: ok[m].count("no") for m in key_members},
        }
        keys_no = {
            r for k, r in enumerate(refs) if sum(ok[m][k] == "no" for m in key_members) >= quorum
        }
    against_truth = [
        r for k, r in enumerate(refs) if sum(labels[m][k] != truth[k] for m in members) >= quorum
    ]
    complete = not absent and len(key_members) in (0, len(members))
    all_keys = bool(key_members) and len(key_members) == len(everyone)
    n = len(everyone)
    if n == 2 and quorum == 2:
        who, again, errors = "both members", "both", "both_against_benchmark"
    else:
        count = NUMBER.get(quorum, str(quorum))
        total = NUMBER.get(n, str(n))
        who, again = f"at least {count} of the {total} members", f"at least {count}"
        errors = f"{count}_or_more_against_benchmark"
    if benchmark in LABEL_REJECTS:
        what = "the family" if benchmark == "mem-inv-bench" else "the benchmark's answerability"
        rule = f"{who} label otherwise than {what}, or {again} answer no on the keys"
        rejected_set = keys_no | set(against_truth)
    else:
        rule = f"{who} answer no on the keys"
        rejected_set = keys_no
    rejected = [r for r in refs if r in rejected_set]
    over = len(rejected) > stop_share * len(refs)
    stop: bool | None = over if all_keys else (True if over else None)
    action: dict[str, Any]
    if stop is True:
        action = {"on_stop": on_stop, "means": ON_STOP[on_stop]}
        if on_stop == "drop":
            action["kept"] = len(refs) - len(rejected)
    else:
        action = {"on_stop": on_stop, "means": None}
    # Beside the registered statistics, the blind sheets alone (card PC13).
    blind = [m for m in members if kinds[m].kind == "member"]
    blind_keys = [m for m in key_members if kinds[m].kind == "member"]
    blind_set = {
        r for k, r in enumerate(refs) if sum(ok[m][k] == "no" for m in blind_keys) >= quorum
    }
    if benchmark in LABEL_REJECTS:
        blind_set |= {
            r for k, r in enumerate(refs) if sum(labels[m][k] != truth[k] for m in blind) >= quorum
        }
    blind_rejected = [r for r in refs if r in blind_set]
    blind_over = len(blind_rejected) > stop_share * len(refs)
    blind_everyone = [m for m in everyone if kinds[m].kind == "member"]
    blind_complete = bool(blind_everyone) and all(m in blind_keys for m in blind_everyone)
    blind_stop: bool | None = blind_over if blind_complete else (True if blind_over else None)
    return {
        "items": len(refs),
        "members": everyone,
        "label": {
            "between_members": _between(labels, members) if len(members) >= 2 else None,
            "against_benchmark": {m: against(m) for m in members},
            errors: against_truth,
        },
        "keys_ok": keys_ok,
        "rejected": {"rule": rule, "refs": rejected, "count": len(rejected)},
        "stop_share": stop_share,
        "stop": stop,
        "reject_quorum": quorum,
        "action": action,
        "complete": complete,
        "present": list(members),
        "missing": absent,
        "sheets": _sheets(kinds, everyone, members),
        "between_blind_members": {
            "names": blind,
            "label": _between(labels, blind) if len(blind) >= 2 else None,
            "keys_ok": _between(ok, blind_keys) if len(blind_keys) >= 2 else None,
        },
        "rests_on_model_proposed": [r for r in rejected if r not in blind_set],
        "blind_alone": {
            "names": blind,
            "rejected": blind_rejected,
            "count": len(blind_rejected),
            "stop": blind_stop,
        },
        "wording": wording(kinds, members, n),
        "record_note": RECORD_NOTE,
    }


def compare_dir(
    directory: Path,
    members: Sequence[str],
    drawn: Mapping[str, Sequence[AuditItem]],
    *,
    stop_share: float,
    quorum: int = REJECT_QUORUM,
    on_stop: str = "pause",
    declared: Mapping[str, Declaration] | None = None,
    standing: bool = False,
) -> dict[str, Any]:
    """Every benchmark of the draw, from the members' sheets in `directory`.

    `declared` defaults to what is recorded beside the sheets, each member with no record
    a member's blind reading (`resolve_readers` with no config).
    """
    if len(members) not in (2, 3) or len(set(members)) != len(members):
        raise ValueError("the audit compares two or three distinct members")
    if not 0.0 < stop_share < 1.0:
        raise ValueError("stop_share must lie in (0, 1)")
    if not 1 <= quorum <= len(members):
        raise ValueError(f"reject_quorum must lie in 1..{len(members)}, not {quorum}")
    if on_stop not in ON_STOP:
        raise ValueError(f"on_stop must be one of {sorted(ON_STOP)}, not {on_stop!r}")
    kinds = declared if declared is not None else resolve_readers(members, directory, None)
    # A declaration bound by sheets' sha256 is checked against their bytes now.
    kinds = {m: replace(d, changed=changed_since_declared(directory, m)) for m, d in kinds.items()}
    missing = [m for m in members if m not in kinds]
    if missing:
        raise ValueError(f"no declaration for {', '.join(missing)}")
    return {
        b: compare(
            b,
            items,
            directory,
            members,
            stop_share=stop_share,
            quorum=quorum,
            on_stop=on_stop,
            declared=kinds,
            standing=standing,
        )
        for b, items in sorted(drawn.items())
    }


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--dir", type=Path)
    parser.add_argument(
        "--members",
        help="two or three member names, comma separated; the config's members by default",
    )
    parser.add_argument("--out", type=Path)
    parser.add_argument(
        "--standing",
        action="store_true",
        help="report on the sheets that are in when some members' are missing or left blank",
    )
    args = parser.parse_args(argv)
    config = load_config(args.config)
    directory = args.dir if args.dir is not None else REPO / str(config["out"])
    configured = [str(m) for m in config["members"]]
    members = configured if args.members is None else [m for m in str(args.members).split(",") if m]
    if sorted(members) != sorted(configured):
        raise ValueError(
            f"--members names {', '.join(members)}, but the config's members are "
            f"{', '.join(configured)}"
        )
    declared = resolve_readers(members, directory, readers(config) if "readers" in config else None)
    result = compare_dir(
        directory,
        members,
        draw(config),
        stop_share=float(config["stop_share"]),
        quorum=int(config["reject_quorum"]),
        on_stop=str(config["on_stop"]),
        declared=declared,
        standing=bool(args.standing),
    )
    out = args.out if args.out is not None else directory / "agreement.json"
    write_result(out, result)
    for benchmark, r in result.items():
        b = r["label"]["between_members"]
        q = r["reject_quorum"]
        if b is None:
            agree = "no two sheets to compare"
        elif "kappa" in b:
            agree = (
                f"members disagree on {b['disagreements']} ({b['rate']:.3f}), kappa {b['kappa']}"
            )
        else:
            agree = (
                f"members disagree on {b['disagreements']} ({b['rate']:.3f}), "
                f"Fleiss' kappa {b['fleiss_kappa']}"
            )
        reject = f"{q} or more of {len(members)} reject"
        print(
            f"label-audit: {benchmark}: {r['items']} items, {agree}; {reject} "
            f"{r['rejected']['count']}, stop {r['stop']}"
        )
        for m, s in r["sheets"].items():
            state = "" if s["present"] else " (not in)"
            print(f"label-audit:   {m}: {s['made']}{state}")
        print(f"label-audit:   wording: {r['wording']}")
        print(f"label-audit:   {RECORD_NOTE}")
    print(f"label-audit: written to {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
