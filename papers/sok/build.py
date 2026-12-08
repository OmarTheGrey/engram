"""Build the SoK's data products from the coded corpus. No network, no model.

Inputs (all under this folder):
  corpus/coded/*.json, corpus/topup/*.json   coded candidate sources (CODEBOOK.md)
  corpus/selection.tsv                       the sources the paper analyses and cites
  corpus/evidence/*.json                     full-text verification records for the controls
  corpus/arxiv-meta.json                     arXiv API records (fetch_meta.py)
  corpus/venues.json, corpus/extra-refs.bib  publication venues and non-arXiv references
  corpus/screening.json                      the counts of the screening flow, with their sources
  tables/*.json                              which evidence the tables print

Outputs:
  corpus/corpus.json, corpus/corpus.csv      every candidate, with a `selected` flag
  refs.bib                                   one entry per selected source
  generated/*.tex, generated/*.dat           numbers, table bodies and plot data the paper inputs

Run:  python build.py          (writes everything)
      python build.py --check  (validates only; exit 1 on any problem)
"""

from __future__ import annotations

import csv
import json
import re
import sys
from collections import Counter
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
CORPUS = HERE / "corpus"
GEN = HERE / "generated"

TYPES = {"attack", "defence", "system", "benchmark", "measurement", "survey", "formal", "position"}
KINDS = {"conversational", "profile", "shared", "procedural", "knowledge-base", "any"}
STAGES = {"ingest", "write", "maintain", "read", "use", "retain", "delete", "promote", "audit"}
PROPS = {
    "integrity",
    "confidentiality",
    "authority",
    "freshness",
    "erasure",
    "accountability",
    "procedural-safety",
    "utility",
}
POINTS = {"write", "maintain", "read", "use", "retain", "delete", "promote", "none"}
DECIDERS = {"code", "model", "hybrid", "acting-model", "human", "unclear"}
EVIDENCE = {"content", "origin", "label", "time", "outcome", "consensus"}
CHANNELS = {
    "user-query",
    "tool-output",
    "web-or-document",
    "shared-memory-peer",
    "skill-supply-chain",
    "agent-own-output",
    "direct-store-access",
}
VMG = (
    "write_authorization",
    "provenance_visibility",
    "principal_scoped_retrieval",
    "rollback",
    "verified_forgetting",
)
NOT_SOURCES = {"products.json"}  # coded with a different schema; handled by products()

problems: list[str] = []


def read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def tex(s: str) -> str:
    """Escape text for LaTeX."""
    s = s.replace("\\", r"\textbackslash{}")
    for a, b in (("&", r"\&"), ("%", r"\%"), ("#", r"\#"), ("_", r"\_"), ("$", r"\$")):
        s = s.replace(a, b)
    s = s.replace("~", r"\textasciitilde{}").replace("^", r"\textasciicircum{}")
    s = s.replace("’", "'").replace("‘", "`").replace("“", "``").replace("”", "''")
    return s.replace("–", "--").replace("—", "---").replace(" ", " ")


# ---------------------------------------------------------------- corpus


def load() -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    seen: set[str] = set()
    for folder, origin in (("coded", "sweep"), ("topup", "topup")):
        for path in sorted((CORPUS / folder).glob("*.json")):
            if path.name in NOT_SOURCES:
                continue
            for row in read_json(path):
                rid = str(row.get("id"))
                if rid in seen:  # the same paper found by two searches: keep the first coding
                    continue
                seen.add(rid)
                row["_origin"] = origin
                row["_file"] = path.name
                rows.append(row)
    return rows


def validate(rows: list[dict[str, Any]]) -> None:
    def bad(row: dict[str, Any], msg: str) -> None:
        problems.append(f"{row.get('_file')}: {row.get('id')}: {msg}")

    def subset(row: dict[str, Any], name: str, value: Any, allowed: set[str]) -> None:
        if not isinstance(value, list) or not set(value) <= allowed:
            bad(row, f"{name} has values outside the codebook: {value}")

    for row in rows:
        if row.get("relevance") not in {"core", "context", "exclude"}:
            bad(row, f"relevance {row.get('relevance')!r}")
        subset(row, "types", row.get("types"), TYPES)
        subset(row, "memory_kinds", row.get("memory_kinds"), KINDS)
        subset(row, "stages", row.get("stages"), STAGES)
        subset(row, "properties", row.get("properties"), PROPS)
        attack = row.get("attack")
        if attack:
            subset(row, "attack.channel", attack.get("channel"), CHANNELS)
        control = row.get("control")
        if control:
            subset(row, "control.enforcement_points", control.get("enforcement_points"), POINTS)
            subset(row, "control.evidence", control.get("evidence"), EVIDENCE)
            if control.get("decider") not in DECIDERS:
                bad(row, f"control.decider {control.get('decider')!r}")
        text = json.dumps(row, ensure_ascii=False)
        if "—" in text or "–" in text:
            bad(row, "contains an em or en dash")


def selection() -> list[tuple[str, str]]:
    lines = (CORPUS / "selection.tsv").read_text(encoding="utf-8").strip().split("\n")[1:]
    out = [tuple(line.split("\t")) for line in lines if line.strip()]
    ids = [i for _, i in out]
    for i, n in Counter(ids).items():
        if n > 1:
            problems.append(f"selection.tsv: {i} listed {n} times")
    return [(g, i) for g, i in out]


# ---------------------------------------------------------------- evidence


RECORDS: dict[str, list[dict[str, Any]]] = {}


def evidence() -> dict[str, str]:
    """Paper id -> the concatenated JSON text of its verification records. Also fills RECORDS."""
    out: dict[str, str] = {}
    for path in sorted((CORPUS / "evidence").glob("*.json")):
        for rec in read_json(path):
            out[rec["id"]] = out.get(rec["id"], "") + json.dumps(rec, ensure_ascii=False)
            RECORDS.setdefault(rec["id"], []).append(rec)
    return out


def _dicts(node: Any) -> Any:
    if isinstance(node, dict):
        yield node
        for v in node.values():
            yield from _dicts(v)
    elif isinstance(node, list):
        for v in node:
            yield from _dicts(v)


def _strings(node: Any) -> Any:
    if isinstance(node, str):
        yield node
    elif isinstance(node, dict):
        for v in node.values():
            yield from _strings(v)
    elif isinstance(node, list):
        for v in node:
            yield from _strings(v)


def _has(text: str, x: float) -> bool:
    return any(re.search(rf"(?<![\d.]){re.escape(v)}(?![\d])", text) for v in variants(x))


def _same(a: Any, b: float) -> bool:
    try:
        return a is not None and abs(float(a) - b) < 1e-9
    except (TypeError, ValueError):
        return False


PAIR_LOG: list[str] = []


def pair_in_evidence(rid: str, a: float | None, b: float | None, what: str) -> None:
    """A printed pair must occur together in its paper's record: as the without and with of one entry, or failing
    that inside one quotation or sentence. Two numbers found in different places of a record do not make a pair."""
    if a is None or b is None:
        return
    recs = RECORDS.get(rid)
    if not recs:
        problems.append(f"tables: {rid}: no verification record ({what})")
        return
    level = None
    if any(_same(d.get("without"), a) and _same(d.get("with"), b) for r in recs for d in _dicts(r)):
        level = "entry"
    elif any(_has(s, a) and _has(s, b) for r in recs for s in _strings(r)):
        level = "quotation"
    if level is None:
        problems.append(
            f"tables: {rid}: the pair {a}, {b} ({what}) does not occur together in its verification record"
        )
    PAIR_LOG.append(f"{rid}	{what}	{a}	{b}	{level}")


def variants(x: float) -> set[str]:
    out = {str(x), f"{x:g}", f"{x:.1f}", f"{x:.2f}", f"{x:.3f}"}
    if float(x).is_integer():
        out.add(str(int(x)))
    return out


def in_evidence(ev: dict[str, str], rid: str, x: float | None, what: str) -> None:
    if x is None:
        return
    text = ev.get(rid)
    if text is None:
        problems.append(f"tables: {rid}: no verification record ({what})")
        return
    if not any(re.search(rf"(?<![\d.]){re.escape(v)}(?![\d])", text) for v in variants(x)):
        problems.append(f"tables: {rid}: {x} ({what}) is not in its verification record")


def decimals(x: float) -> int:
    s = f"{x:.3f}".rstrip("0")
    return len(s.split(".")[1]) if "." in s else 0


def fmt(x: float, places: int | None = None) -> str:
    return f"{x:.{decimals(x) if places is None else places}f}"


def pair(a: float, b: float) -> tuple[str, str]:
    """Print two numbers of one metric with the same number of decimal places."""
    places = max(decimals(a), decimals(b))
    return fmt(a, places), fmt(b, places)


# ---------------------------------------------------------------- tables

EV_ORDER = "OLTUSC"
GROUPS = ["recorded", "mixed", "content", "acting"]
LEVEL = {"retrieval": "ret", "context": "ctx", "action": "act"}


def group_of(row: dict[str, Any]) -> str:
    """The group of a control, computed from its coded fields. The rule the paper states in Section 5."""
    labels = set(row["label_src"].split(","))
    if row["decider"] == "acting-model":
        return "acting"
    if row["decider"] == "model" or labels == {"N"}:
        return "content"
    if row["decider"] == "code" and not row["reads_content"] and labels <= {"R", "E"}:
        return "recorded"
    return "mixed"


def check_audit(row: dict[str, Any], audit: dict[tuple[str, str], dict[str, Any]]) -> None:
    """The audit fields of a row must be those of tables/row-audit.json, or of the record's row_audit object."""
    key = (row["name"], row["id"])
    if key in audit:
        a = audit[key]
        want = {
            "decider": a["decider"],
            "reads_content": a["reads_content"],
            "label_src": a["label_src"].replace(" ", ""),
            "level": a["level"],
            "zero_basis": a["zero_basis"],
        }
    else:
        found = [r["row_audit"] for r in RECORDS.get(row["id"], []) if "row_audit" in r]
        if not found:
            problems.append(
                f"controls.json: {row['name']} ({row['id']}): no audit of this row in row-audit.json or its record"
            )
            return
        a = found[0]
        want = {k: a[k] for k in ("reads_content", "label_src", "level", "zero_basis") if k in a}
    for k, v in want.items():
        if row.get(k) != v and k not in row.get("audit_differs", {}):
            problems.append(
                f"controls.json: {row['name']} ({row['id']}): {k} is {row.get(k)!r}, its audit says {v!r}"
            )


def controls_table(ev: dict[str, str]) -> None:
    spec = read_json(HERE / "tables" / "controls.json")
    audit_file = read_json(HERE / "tables" / "row-audit.json")
    audit = {(r["name"], r["id"]): r for r in audit_file["rows"]}
    rows = spec["rows"]
    for row in rows:
        check_audit(row, audit)
        row["g"] = group_of(row)
    lines: list[str] = []
    points: dict[tuple[str, str], dict[tuple[str, str], list[int]]] = {}
    n = 0
    for gkey in GROUPS:
        lines.append(
            rf"\multicolumn{{21}}{{@{{}}l}}{{\textit{{{tex(spec['group_titles'][gkey])}}}}}\\"
        )
        for row in rows:
            if row["g"] != gkey:
                continue
            n += 1
            row["n"] = n
            rid = row["id"]
            sec = row["sec"]
            ben = row["ben"]
            pair_in_evidence(rid, sec[1], sec[2], f"{row['name']} targeted failure")
            if ben:
                pair_in_evidence(rid, ben[1], ben[2], f"{row['name']} benign utility")
            if "adaptive_value" in row:
                in_evidence(ev, rid, row["adaptive_value"], f"{row['name']} adaptive")
            dots = " & ".join(r"\yes" if str(d) in row["points"] else "" for d in range(1, 8))
            evs = "".join(c for c in EV_ORDER if c in row["ev"])
            lab = r"\na" if row["label_src"] == "N" else row["label_src"].replace(",", "")
            adp = {"y": r"\yes", "p": r"\half", "n": r"\no", "na": r"\na"}[row["adaptive"]]
            peer = r"\yes" if row["peer"] else r"\no"
            rep = {"y": r"\yes", "n": r"\no", "?": "?"}[row["repeated"]]
            if "places" in row:
                s1, s2 = fmt(sec[1], row["places"]), fmt(sec[2], row["places"])
            else:
                s1, s2 = pair(sec[1], sec[2])
            if row["baseline_kind"] == "other-control":
                s1 += r"$^\ddagger$"
            if sec[2] == 0 and row["zero_basis"] == "construction":
                s2 += r"$^\dagger$"
            secv = rf"{tex(sec[0])} & {s1} & {s2}"
            if "adaptive_value" in row:
                secv += rf"\,/\,{fmt(row['adaptive_value'])}$^\ast$"
            if ben:
                if "places" in row:
                    b1, b2 = fmt(ben[1], row["places"]), fmt(ben[2], row["places"])
                else:
                    b1, b2 = pair(ben[1], ben[2])
                benv = rf"{tex(ben[0])} & {b1} & {b2}"
            else:
                benv = r"\na & & "
            lines.append(
                rf"{n} & {tex(row['name'])}~\cite{{{rid}}} & {dots} & \textsf{{{evs}}} & {lab} & {LEVEL[row['level']]} & "
                rf"{adp} & {peer} & {rep} & {secv} & {benv}\\"
            )
            if ben and sec[1]:
                x = sec[2] / sec[1]
                if row.get("ben_lower_better"):
                    y = (100 - ben[2]) / (100 - ben[1])
                else:
                    y = ben[2] / ben[1]
                points.setdefault((gkey, row["ben_kind"]), {}).setdefault(
                    (f"{x:.3f}", f"{y:.3f}"), []
                ).append(n)
        lines.append(r"\addlinespace[2pt]")
    (GEN / "controls-table.tex").write_text("\n".join(lines[:-1]) + "\n", encoding="utf-8")
    anchors = spec.get("anchors", {})
    style = {
        "recorded": ("square*", "2.1pt", "blue!70!black", "code, recorded evidence"),
        "mixed": ("triangle*", "2.6pt", "orange!85!black", "code with a model or a person"),
        "content": ("*", "2.1pt", "red!75!black", "decision reads content"),
        "acting": ("diamond*", "2.6pt", "green!45!black", "acting model told"),
    }
    plots: list[str] = []
    for gkey in GROUPS:
        first = True
        for kind in ("task", "recall"):
            pts = points.get((gkey, kind), {})
            if not pts:
                continue
            out = ["x y n anchor"]
            for (x, y), ns in pts.items():
                label = ",".join(str(i) for i in ns)
                out.append(f"{x} {y} {{{label}}} {{{anchors.get(label, 'south west')}}}")
            (GEN / f"scatter-{gkey}-{kind}.dat").write_text("\n".join(out) + "\n", encoding="utf-8")
            mark, size, colour, legend = style[gkey]
            opts = f"lab, only marks, mark={mark}, mark size={size}, color={colour}"
            if kind == "recall":
                opts += ", mark options={fill=white}"
            if not first:
                opts += ", forget plot"
            plots.append(
                rf"\addplot[{opts}] table[x=x, y=y, meta=n] {{generated/scatter-{gkey}-{kind}.dat}};"
            )
            if first:
                plots.append(rf"\addlegendentry{{{legend}}}")
            first = False
    (GEN / "scatter-plots.tex").write_text("\n".join(plots) + "\n", encoding="utf-8")

    def residual(r: dict[str, Any]) -> float:
        return r["sec"][2] / r["sec"][1]

    def by(g: str) -> list[dict[str, Any]]:
        return [r for r in rows if r["g"] == g]

    rec = by("recorded")
    macros["nRecordedRows"] = len(rec)
    macros["nRecordedZero"] = sum(r["sec"][2] == 0 for r in rec)
    macros["nRecordedZeroConstruction"] = sum(
        r["sec"][2] == 0 and r["zero_basis"] == "construction" for r in rec
    )
    macros["nRecordedZeroMeasured"] = sum(
        r["sec"][2] == 0 and r["zero_basis"] == "measured" for r in rec
    )
    macros["nRecordedLabelExperiment"] = sum("E" in r["label_src"] for r in rec)
    macros["nRecordedAdaptive"] = sum(r["adaptive"] in {"y", "p"} for r in rec)
    macros["nRecordedEndToEndAdaptive"] = sum(
        r["sec"][2] == 0 and r["adaptive"] == "y" and r["level"] == "action" for r in rec
    )
    macros["nZeroRows"] = sum(r["sec"][2] == 0 for r in rows)
    macros["nZeroConstruction"] = sum(
        r["sec"][2] == 0 and r["zero_basis"] == "construction" for r in rows
    )
    for g, name in (("mixed", "Mixed"), ("content", "Content"), ("acting", "Acting")):
        rs = by(g)
        macros[f"n{name}Rows"] = len(rs)
        macros[f"pct{name}ResidualMin"] = round(100 * min(residual(r) for r in rs))
        macros[f"pct{name}ResidualMax"] = round(100 * max(residual(r) for r in rs))
        macros[f"n{name}Adaptive"] = sum(r["adaptive"] in {"y", "p"} for r in rs)
        macros[f"n{name}Adversarial"] = sum(r["adaptive"] != "na" for r in rs)
    for d in range(1, 8):
        macros[f"nRowsD{d}"] = sum(str(d) in r["points"] for r in rows)
    macros["nPlotted"] = sum(r["ben"] is not None for r in rows)
    macros["nPlottedRecall"] = sum(r["ben"] is not None and r["ben_kind"] == "recall" for r in rows)
    macros["nControlRows"] = len(rows)
    macros["nControlPapers"] = len({r["id"] for r in rows})
    macros["nAdaptiveTested"] = sum(r["adaptive"] in {"y", "p"} for r in rows)
    macros["nAdaptiveApplicable"] = sum(r["adaptive"] != "na" for r in rows)
    macros["nBenignReported"] = sum(r["ben"] is not None for r in rows)
    macros["nRowsPeer"] = sum(r["peer"] for r in rows)
    macros["nRowsRepeated"] = sum(r["repeated"] == "y" for r in rows)
    macros["nRowsLevelAction"] = sum(r["level"] == "action" for r in rows)
    for row in rows:
        ROW_NUMBER[row["name"]] = row["n"]
        camel = "".join(w[0].upper() + w[1:] for w in re.split(r"[^A-Za-z]+", row["name"]) if w)
        macros["row" + camel] = row["n"]
        macros["pctResidual" + camel] = round(100 * row["sec"][2] / row["sec"][1])
    cross_table(rows, audit_file["cross_evaluations"])
    practice_audit(rows, told_table())


ROW_NUMBER: dict[str, int] = {}
KIND_TITLE = {
    "recorded": "Code on recorded evidence",
    "content": "Decisions that read content",
}


def cross_table(rows: list[dict[str, Any]], audit_cross: list[dict[str, Any]]) -> None:
    """Controls evaluated by someone other than their proposer, or by the proposer in a setting where they miss."""
    spec = read_json(HERE / "tables" / "cross.json")

    def audited(e: dict[str, Any]) -> bool:
        """An audited evaluation in the same paper with this baseline and this result, the result in its quotation."""
        return any(
            c["evaluated_in"] == e["in"]
            and _same(c["without"], e["without"])
            and _same(c["with"], e["with"])
            and _has(str(c.get("quote", "")), e["with"])
            for c in audit_cross
        )

    lines: list[str] = []
    independent: set[str] = set()
    for kind in ("recorded", "content"):
        lines.append(rf"\multicolumn{{5}}{{@{{}}l}}{{\textit{{{KIND_TITLE[kind]}}}}}\\")
        for e in spec["rows"]:
            if e["kind"] != kind:
                continue
            a, b = e["without"], e["with"]
            if not audited(e):
                pair_in_evidence(e["in"], a, b, f"cross table: {e['control']}")
            w1, w2 = pair(a, b)
            if e.get("adaptive"):
                w2 += r"$^\ast$"
            name = tex(e["control"])
            if e.get("by_proposer"):
                name += r"$^\circ$"
            if e.get("row"):
                if e["row"] not in ROW_NUMBER:
                    problems.append(f"cross.json: {e['row']} is not a row of the controls table")
                else:
                    name += rf" ({ROW_NUMBER[e['row']]})"
                    if not e.get("by_proposer"):
                        independent.add(e["row"])
            lines.append(rf"{name} & \cite{{{e['in']}}} & {tex(e['measure'])} & {w1} & {w2}\\")
        lines.append(r"\addlinespace[2pt]")
    (GEN / "cross-table.tex").write_text("\n".join(lines[:-1]) + "\n", encoding="utf-8")
    macros["nCrossRows"] = len(spec["rows"])
    macros["nCrossPapers"] = len({e["in"] for e in spec["rows"]})
    macros["nRowsIndependent"] = len(independent)
    for key, val in spec.get("macros", {}).items():
        # derived numbers the prose quotes, each computed here from pairs checked above
        kind, name = val["of"], val["control"]
        rs = [
            e["with"] / e["without"] for e in spec["rows"] if e["control"] == name and e["without"]
        ]
        if not rs:
            problems.append(f"cross.json: macro {key}: no rows for {name}")
            continue
        macros[key] = round(100 * (min(rs) if kind == "min" else max(rs)))


def _num(x: Any) -> bool:
    return isinstance(x, (int, float)) and not isinstance(x, bool)


def told_table() -> set[str]:
    """The told-and-enforced table, built from tables/told-audit.json. Returns the ids of its studies."""
    spec = read_json(HERE / "tables" / "told.json")
    audit = read_json(HERE / "tables" / "told-audit.json")
    studies = {s["id"]: s for s in audit["studies"] + audit["screened"]}
    lines: list[str] = []
    printed_shares: list[float] = []
    lows: list[float] = []
    highs: list[float] = []
    total = at_least_total = ties = 0
    statuses: list[str] = []
    reversal_rows = 0
    for e in spec["rows"]:
        s = studies.get(e["id"])
        if s is None:
            problems.append(f"told.json: {e['id']} has no audit in told-audit.json")
            continue
        lower = s["lower_is_better"]
        arms = [a for a in s["enforced_arms"] if a["name"].startswith(e["enf_arm"])]
        if not arms:
            problems.append(f"told.json: {e['id']}: no enforced arm named {e['enf_arm']}")
            continue
        status = arms[0]["status"]
        same = arms[0].get("same_policy_as_told") is True
        if status not in {"measured", "oracle", "by-construction"}:
            problems.append(
                f"told.json: {e['id']} {e['enf_arm']}: status {status!r} does not meet the inclusion rule"
            )
        splits = e.get("splits") or [e.get("split")]
        arms: list[dict[str, Any]] = []
        models_seen: set[str] = set()
        for sp in splits:
            for t in s["triples"]:
                if not str(t["told_arm"]).startswith(e["told_arm"]) or not str(
                    t["enforced_arm"]
                ).startswith(e["enf_arm"]):
                    continue
                if sp and sp not in str(t["split"]):
                    continue
                if (
                    len(splits) > 1
                ):  # a model reported in two splits counts once, in the first split named
                    if t["model"] in models_seen:
                        continue
                    models_seen.add(t["model"])
                arms.append(t)
        pooled = [
            t
            for t in arms
            if ("pooled" in e and t["model"] == e["pooled"])
            or ("pooled_split" in e and t["split"] == e["pooled_split"])
        ]
        tr = [t for t in arms if _num(t["told"]) and _num(t["enforced"])]
        units = [] if e.get("pooled_only") else [t for t in tr if t not in pooled]
        if not arms or (not units and not pooled):
            problems.append(
                f"told.json: {e['id']} {e['told_arm']} / {e['enf_arm']}: no triple matches"
            )
            continue

        def adv(t: dict[str, Any]) -> float:
            return (t["told"] - t["enforced"]) if lower else (t["enforced"] - t["told"])

        def value(x: Any) -> float | None:
            """A number, or a count such as 16/150 read as a share."""
            if _num(x):
                return float(x)
            m = re.fullmatch(r"(\d+)/(\d+)", str(x))
            return int(m.group(1)) / int(m.group(2)) if m else None

        def share(t: dict[str, Any]) -> float | None:
            none, told_v, enf = value(t["none"]), value(t["told"]), value(t["enforced"])
            if none is None or told_v is None or enf is None or enf == none:
                return None
            return (told_v - none) / (enf - none)

        p = pooled[0] if pooled else min(units, key=adv)
        for key, arm in (("none", "told_arm"), ("told", "told_arm"), ("enforced", "enforced_arm")):
            # each printed value must be quoted in a triple of this study that uses the same arm
            if _num(p[key]):
                found = any(
                    t[arm] == p[arm]
                    and _same(t[key], p[key])
                    and _has(str(t.get("quote", "")), p[key])
                    for t in s["triples"]
                )
            elif p[key] is None:
                found = True
            else:
                found = any(
                    t[arm] == p[arm] and str(p[key]) in str(t.get("quote", ""))
                    for t in s["triples"]
                )
            if not found:
                problems.append(
                    f"told-audit.json: {e['id']}: {p[key]} ({key}) is not in a quotation of that arm"
                )
        k = sum(adv(t) >= 0 for t in units)
        m = len(units)
        extra = e.get(
            "extra"
        )  # comparisons the source reports as differences, with no arm values to print
        if extra:
            k += extra["enforced_at_least"]
            m += extra["comparisons"]
        total += m
        at_least_total += k
        ties += sum(adv(t) == 0 for t in units)
        reversal_rows += k < m
        statuses.append(status)
        shares = [x for x in (share(t) for t in units) if x is not None]
        ps = share(p)
        if ps is not None:
            printed_shares.append(ps)
            shares.append(ps)
        if shares:
            lows.append(min(shares))
            highs.append(max(shares))
        vals = [p[key] for key in ("none", "told", "enforced") if _num(p[key])]
        places = max((decimals(v) for v in vals), default=0)

        def show(x: Any) -> str:
            return fmt(x, places) if _num(x) else (r"\na" if x is None else tex(str(x)))

        none = show(p["none"])
        arrow = r"\down" if lower else r"\up"
        mark = {"measured": "m", "oracle": "o", "by-construction": "c"}.get(status, "?")
        if e["enforcer"] == "model":
            mark += r"$^\circ$"
        name = tex(e["study"]) + ("" if same else r"$^\star$")
        count = rf"{k}/{m} {tex(e['unit'])}" if m else r"\na"
        lines.append(
            rf"{name}~\cite{{{e['id']}}} & {tex(e['metric'])}\,{arrow} & {none} & {show(p['told'])} & "
            rf"{tex(e['told_how'])} & {show(p['enforced'])} & {tex(e['enf_how'])} & {mark} & {count}\\"
        )
    (GEN / "told-table.tex").write_text("\n".join(lines) + "\n", encoding="utf-8")

    def median(xs: list[float]) -> float:
        xs = sorted(xs)
        mid = len(xs) // 2
        return xs[mid] if len(xs) % 2 else (xs[mid - 1] + xs[mid]) / 2

    ids = {e["id"] for e in spec["rows"]}
    macros["nToldRows"] = len(spec["rows"])
    macros["nToldPapers"] = len(ids)
    macros["nToldComparisons"] = total
    macros["nToldEnforcedAtLeast"] = at_least_total
    macros["nToldTied"] = ties
    macros["nToldReversed"] = total - at_least_total
    macros["nToldRowsWithReversal"] = reversal_rows
    macros["nToldMeasured"] = sum(x == "measured" for x in statuses)
    macros["nToldIdealised"] = sum(x in {"oracle", "by-construction"} for x in statuses)
    macros["nToldWithBaseline"] = len(printed_shares)
    macros["pctToldShareMedian"] = round(100 * median(printed_shares))
    macros["pctToldShareMedianLow"] = round(100 * median(lows))
    macros["pctToldShareMedianHigh"] = round(100 * median(highs))
    macros["nToldExcluded"] = len(spec["excluded"])
    return ids


def practice_audit(rows: list[dict[str, Any]], told_ids: set[str]) -> None:
    """Evaluation practice of one population: the papers behind the controls table."""
    ids = sorted({r["id"] for r in rows})
    macros["nAudited"] = len(ids)

    def any_row(rid: str, test: Any) -> bool:
        return any(test(r) for r in rows if r["id"] == rid)

    adversarial = [i for i in ids if any_row(i, lambda r: r["adaptive"] != "na")]
    macros["nAuditAdversarial"] = len(adversarial)
    macros["nAuditAdaptive"] = sum(
        any_row(i, lambda r: r["adaptive"] in {"y", "p"}) for i in adversarial
    )
    macros["nAuditRepeated"] = sum(any_row(i, lambda r: r["repeated"] == "y") for i in ids)
    macros["nAuditPeer"] = sum(any_row(i, lambda r: r["peer"]) for i in ids)
    macros["nAuditBenign"] = sum(any_row(i, lambda r: r["ben"] is not None) for i in ids)
    macros["nAuditInstruction"] = sum(i in told_ids for i in ids)
    recs = {i: RECORDS.get(i, []) for i in ids}
    macros["nAuditArtifact"] = sum(
        any(re.search(r"https?://|github\.com", str(r.get("artifact", ""))) for r in recs[i])
        for i in ids
    )
    with_field = [
        i for i in ids if any(isinstance(r.get("baselines_reimplemented"), bool) for r in recs[i])
    ]
    macros["nAuditReimplApplicable"] = len(with_field)
    macros["nAuditReimpl"] = sum(
        any(r.get("baselines_reimplemented") is True for r in recs[i]) for i in with_field
    )


# ---------------------------------------------------------------- products

PRODUCT_SKIP_KINDS = {"protocol"}
PRODUCT_SKIP_IDS = {"anthropic-agent-memory-post"}
KIND_LABEL = {
    "assistant": "assistant",
    "enterprise-assistant": "enterprise assistant",
    "coding-agent": "coding agent",
    "memory-store": "memory store",
    "framework-interface": "framework interface",
}


def products() -> None:
    path = CORPUS / "topup" / "products.json"
    if not path.exists():
        return
    rows = [
        r
        for r in read_json(path)
        if r["kind"] not in PRODUCT_SKIP_KINDS and r["id"] not in PRODUCT_SKIP_IDS
    ]
    macros["nProducts"] = len(rows)
    macros["nProductControls"] = sum(len(r["controls"]) for r in rows)
    mark = {"documented": r"\yes", "partial": r"\half", "not-documented": r"\no"}
    data = ["primitive documented partial none"]
    for i, key in enumerate(VMG):
        c = Counter(r["vmg"][key]["level"] for r in rows)
        data.append(f"{i} {c['documented']} {c['partial']} {c['not-documented']}")
        name = "".join(w.capitalize() for w in key.split("_"))
        macros[f"nProd{name}Full"] = c["documented"]
        macros[f"nProd{name}None"] = c["not-documented"]
    logs = Counter(r["decision_log"] for r in rows)
    data.append(f"5 {logs['yes']} {logs['partial']} {logs['no'] + logs['unclear']}")
    macros["nProdLogFull"] = logs["yes"]
    (GEN / "products-bars.dat").write_text("\n".join(data) + "\n", encoding="utf-8")
    allc = [c for r in rows for c in r["controls"]]
    macros["nProdControlsAdvisory"] = sum(c["enforced"] == "advisory" for c in allc)
    macros["nProdControlsHuman"] = sum(c["decider"] == "human" for c in allc)
    macros["nProdControlsCode"] = sum(c["decider"] == "code" for c in allc)
    order = [
        "assistant",
        "enterprise-assistant",
        "coding-agent",
        "memory-store",
        "framework-interface",
    ]
    headings = {
        "assistant": "Consumer assistants",
        "enterprise-assistant": "Enterprise assistants",
        "coding-agent": "Coding agents",
        "memory-store": "Memory stores",
        "framework-interface": "Framework memory interfaces",
    }
    lines: list[str] = []
    for kind in order:
        group = sorted((x for x in rows if x["kind"] == kind), key=lambda x: x["name"].lower())
        if not group:
            continue
        if lines:
            lines.append(r"\addlinespace[2pt]")
        lines.append(rf"\multicolumn{{7}}{{@{{}}l}}{{\emph{{{headings[kind]}}}}}\\")
        for r in group:
            marks = " & ".join(mark[r["vmg"][k]["level"]] for k in VMG)
            log = {"yes": r"\yes", "partial": r"\half"}.get(r["decision_log"], r"\no")
            short = re.sub(r"\s*\(.*\)$", "", r["name"]).split(",")[0]
            lines.append(rf"{tex(short)} & {marks} & {log}\\")
    (GEN / "products-table.tex").write_text("\n".join(lines) + "\n", encoding="utf-8")


# ---------------------------------------------------------------- benchmarks

PROP_ORDER = [
    "integrity",
    "confidentiality",
    "authority",
    "freshness",
    "erasure",
    "accountability",
    "procedural-safety",
]
STAGE_ORDER = ["write", "maintain", "read", "use", "retain", "delete", "promote"]


def benchmarks_table(by_id: dict[str, dict[str, Any]]) -> None:
    spec = read_json(HERE / "tables" / "benchmarks.json")
    lines: list[str] = []
    prop_count: Counter[str] = Counter()
    stage_count: Counter[str] = Counter()
    for name, rid in spec["rows"]:
        row = by_id.get(rid)
        if row is None:
            problems.append(f"benchmarks.json: {rid} is not in the coded corpus")
            continue
        props = " & ".join(r"\yes" if p in row["properties"] else "" for p in PROP_ORDER)
        stages = " & ".join(r"\yes" if s in row["stages"] else "" for s in STAGE_ORDER)
        prop_count.update(p for p in PROP_ORDER if p in row["properties"])
        stage_count.update(s for s in STAGE_ORDER if s in row["stages"])
        lines.append(rf"{tex(name)}~\cite{{{rid}}} & {props} & {stages}\\")
    (GEN / "benchmarks-table.tex").write_text("\n".join(lines) + "\n", encoding="utf-8")
    macros["nBenchRows"] = len(spec["rows"])
    for p in PROP_ORDER:
        macros["nBench" + "".join(w.capitalize() for w in p.split("-"))] = prop_count[p]
    for s in STAGE_ORDER:
        macros["nBenchStage" + s.capitalize()] = stage_count[s]


# ---------------------------------------------------------------- citations


def check_citations(sel: list[tuple[str, str]]) -> None:
    """Every selected source is cited in the text, and every cited key is selected."""
    cited: set[str] = set()
    for path in [
        HERE / "main.tex",
        *sorted((HERE / "sec").glob("*.tex")),
        *sorted(GEN.glob("*.tex")),
    ]:
        if not path.exists():
            continue
        for group in re.findall(r"\\cite\{([^}]*)\}", path.read_text(encoding="utf-8")):
            cited.update(k.strip() for k in group.split(","))
    chosen = {i for _, i in sel}
    for key in sorted(cited - chosen):
        problems.append(f"citations: {key} is cited but not in selection.tsv")
    for key in sorted(chosen - cited):
        problems.append(f"citations: {key} is selected but never cited")
    macros["nReferences"] = len(cited & chosen)


# ---------------------------------------------------------------- bibliography


def bib_authors(names: list[str]) -> str:
    out = []
    for n in names:
        m = re.fullmatch(r"(.+) ((?:El|Al) \S+)", n)  # a two-word surname such as El Yagoubi
        if m:
            out.append("{" + m.group(2) + "}, " + m.group(1))
        else:
            out.append("{" + n + "}" if " " not in n else n)
    return " and ".join(out)


def bibliography(sel: list[tuple[str, str]], rows: dict[str, dict[str, Any]]) -> None:
    meta = read_json(CORPUS / "arxiv-meta.json")
    venues = read_json(CORPUS / "venues.json")
    fixes = read_json(CORPUS / "title-fixes.json")  # arXiv records whose titles lost their spaces
    out = [
        "% Generated by build.py from corpus/arxiv-meta.json, corpus/venues.json and corpus/extra-refs.bib. Do not edit.",
        "@IEEEtranBSTCTL{IEEEexample:BSTcontrol,",
        '  CTLuse_forced_etal = "yes", CTLmax_names_forced_etal = "6", CTLnames_show_etal = "1"',
        "}",
        "",
    ]
    extra = (CORPUS / "extra-refs.bib").read_text(encoding="utf-8")
    for _, rid in sel:
        if re.search(rf"@\w+\{{{re.escape(rid)},", extra):
            continue
        m = meta.get(rid)
        if m is None:
            problems.append(f"bib: {rid}: no arXiv record and no entry in extra-refs.bib")
            continue
        year = m["published"][:4]
        title = tex(fixes.get(rid, m["title"]))
        authors = tex(bib_authors(m["authors"]))
        v = venues.get(rid)
        if v and v["type"] == "article":
            out += [
                f"@article{{{rid},",
                f"  author = {{{authors}}},",
                f"  title = {{{{{title}}}}},",
                f"  journal = {{{v['venue']}}},",
                f"  year = {{{v['year']}}},",
                f"  note = {{arXiv:{rid}{m['version']}}},",
                "}",
                "",
            ]
        elif v:
            out += [
                f"@inproceedings{{{rid},",
                f"  author = {{{authors}}},",
                f"  title = {{{{{title}}}}},",
                f"  booktitle = {{{v['venue']}}},",
                f"  year = {{{v['year']}}},",
                f"  note = {{arXiv:{rid}{m['version']}}},",
                "}",
                "",
            ]
        else:
            out += [
                f"@misc{{{rid},",
                f"  author = {{{authors}}},",
                f"  title = {{{{{title}}}}},",
                f"  howpublished = {{arXiv:{rid}{m['version']}}},",
                f"  year = {{{year}}},",
                "}",
                "",
            ]
        if rid in rows and rows[rid].get("relevance") == "exclude":
            problems.append(f"selection: {rid} is coded exclude")
    out.append(extra)
    (HERE / "refs.bib").write_text("\n".join(out), encoding="utf-8")


REASONS = {
    "attack-covered",
    "benchmark-covered",
    "system-no-control-eval",
    "control-same-direction",
    "control-bears-on-finding",
    "near-duplicate",
    "weak-evidence",
    "other",
}


def not_selected(all_rows: list[dict[str, Any]], sel: list[tuple[str, str]]) -> None:
    """Every in-scope paper that is not analysed carries one recorded reason (corpus/not-selected.tsv)."""
    ids = {i for _, i in sel}
    lines = (CORPUS / "not-selected.tsv").read_text(encoding="utf-8").strip().split("\n")[1:]
    recs = [ln.split("\t") for ln in lines if ln.strip()]
    seen = Counter(r[0] for r in recs)
    want = {r["id"] for r in all_rows if r["relevance"] == "core" and r["id"] not in ids}
    for i in sorted(want - set(seen)):
        problems.append(f"not-selected.tsv: {i} is in scope, not selected, and has no reason")
    for i in sorted(set(seen) - want):
        problems.append(f"not-selected.tsv: {i} has a reason but is selected or not in scope")
    for i, n in seen.items():
        if n > 1:
            problems.append(f"not-selected.tsv: {i} listed {n} times")
    counts: Counter[str] = Counter()
    relation: Counter[str] = Counter()
    for r in recs:
        if len(r) != 4 or r[1] not in REASONS:
            problems.append(f"not-selected.tsv: {r[0]}: bad row or reason")
            continue
        counts[r[1]] += 1
        if re.fullmatch(r"\d{4}\.\d{5}", r[2]) and r[2] not in ids:
            problems.append(f"not-selected.tsv: {r[0]} refers to {r[2]}, which is not selected")
        if r[1] == "control-bears-on-finding":
            relation[r[2].split()[-1]] += 1
    macros["nNotSelected"] = len(recs)
    macros["nNotSelCovered"] = (
        counts["attack-covered"] + counts["benchmark-covered"] + counts["near-duplicate"]
    )
    macros["nNotSelNoEval"] = (
        counts["system-no-control-eval"] + counts["weak-evidence"] + counts["other"]
    )
    macros["nNotSelSameDirection"] = counts["control-same-direction"]
    macros["nNotSelBears"] = counts["control-bears-on-finding"]
    macros["nNotSelBearsSupports"] = relation["supports"]
    macros["nNotSelBearsQualifies"] = relation["qualifies"]
    macros["nNotSelBearsContradicts"] = relation["contradicts"]
    by_id = {r["id"]: r for r in all_rows}
    macros["nSelectedInScope"] = sum(by_id[i]["relevance"] == "core" for i in ids if i in by_id)
    macros["nSelectedContext"] = sum(by_id[i]["relevance"] == "context" for i in ids if i in by_id)
    macros["nSelectedUncoded"] = sum(i not in by_id for i in ids)
    venues = read_json(CORPUS / "venues.json")
    macros["nSelUnreviewed"] = sum(i in by_id and i not in venues for i in ids)
    told_audit = read_json(HERE / "tables" / "told-audit.json")
    read_in_full = set(RECORDS) | {s["id"] for s in told_audit["studies"] + told_audit["screened"]}
    macros["nVerified"] = len(read_in_full & ids)


def claims_check() -> None:
    """Counts of the sentence-by-sentence check of the prose against the sources (review/claims-check-*.json)."""
    verdicts: Counter[str] = Counter()
    for path in sorted((HERE / "review").glob("claims-check-*.json")):
        for rec in read_json(path):
            if "verdict" in rec:
                verdicts[rec["verdict"]] += 1
    macros["nClaimsChecked"] = sum(verdicts.values())
    macros["nClaimsNotOk"] = sum(n for v, n in verdicts.items() if v != "ok")
    macros["nClaimsWrong"] = verdicts["wrong"]


# ---------------------------------------------------------------- counts

macros: dict[str, int | str] = {}


def counts(all_rows: list[dict[str, Any]], sel: list[tuple[str, str]]) -> None:
    scr = read_json(CORPUS / "screening.json")
    for key, val in scr["numbers"].items():
        macros[key] = val
    ids = {i for _, i in sel}
    macros["nCandidates"] = len(all_rows)
    macros["nCandidatesSweep"] = sum(r["_origin"] == "sweep" for r in all_rows)
    macros["nCandidatesTopup"] = sum(r["_origin"] == "topup" for r in all_rows)
    macros["nInScope"] = sum(r["relevance"] == "core" for r in all_rows)
    macros["nContext"] = sum(r["relevance"] == "context" for r in all_rows)
    macros["nExcluded"] = sum(r["relevance"] == "exclude" for r in all_rows)
    macros["nSelected"] = len(sel)
    for g, name in (
        ("A", "Found"),
        ("B", "Attack"),
        ("C", "Control"),
        ("D", "Bench"),
        ("E", "Proc"),
    ):
        macros[f"nSel{name}"] = sum(gg == g for gg, _ in sel)
    chosen = [r for r in all_rows if r["id"] in ids]
    macros["nSelectedFromTopup"] = sum(r["_origin"] == "topup" for r in chosen)
    meta = read_json(CORPUS / "arxiv-meta.json")
    years = Counter(meta[i]["published"][:4] for i in ids if i in meta)
    macros["nSelTwentySix"] = years.get("2026", 0)
    halves: Counter[str] = Counter()
    for g, i in sel:
        if i not in meta:
            continue
        y, mth = int(meta[i]["published"][:4]), int(meta[i]["published"][5:7])
        label = f"{y}H{1 if mth <= 6 else 2}" if y >= 2025 else "pre2025"
        halves[f"{label} {g}"] += 1
    periods = ["pre2025", "2025H1", "2025H2", "2026H1", "2026H2"]
    lines = ["period A B C D E"]
    for p in periods:
        lines.append(p + " " + " ".join(str(halves.get(f"{p} {g}", 0)) for g in "ABCDE"))
    (GEN / "timeline.dat").write_text("\n".join(lines) + "\n", encoding="utf-8")


WORDS = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"]


def write_macros() -> None:
    lines = [
        "% Generated by build.py. Every corpus-derived number in the paper is one of these macros."
    ]
    for key in sorted(macros):
        name = re.sub(r"\d", lambda m: WORDS[int(m.group())], key)
        lines.append(rf"\newcommand{{\{name}}}{{{macros[key]}\xspace}}")
    (GEN / "counts.tex").write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> int:
    GEN.mkdir(exist_ok=True)
    rows = load()
    validate(rows)
    sel = selection()
    by_id = {r["id"]: r for r in rows}
    extra = (CORPUS / "extra-refs.bib").read_text(encoding="utf-8")
    for _, rid in sel:
        if rid not in by_id and f"{{{rid}," not in extra:
            problems.append(f"selection.tsv: {rid} is not in the coded corpus")
    ev = evidence()
    controls_table(ev)
    benchmarks_table(by_id)
    products()
    counts(rows, sel)
    not_selected(rows, sel)
    claims_check()
    if "--no-cite-check" not in sys.argv:
        check_citations(sel)
    bibliography(sel, by_id)
    for p in problems:
        print("PROBLEM", p)
    print(f"{len(rows)} candidates, {len(sel)} selected, {len(problems)} problems")
    if "--check" in sys.argv:
        return 1 if problems else 0
    write_macros()
    ids = {i for _, i in sel}
    for r in rows:
        r["selected"] = r["id"] in ids
    (CORPUS / "corpus.json").write_text(
        json.dumps(rows, indent=1, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    with (CORPUS / "corpus.csv").open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(
            [
                "id",
                "title",
                "relevance",
                "selected",
                "types",
                "stages",
                "properties",
                "read_depth",
                "found_by",
            ]
        )
        for r in rows:
            w.writerow(
                [
                    r["id"],
                    re.sub(r"\s+", " ", r["title"]),
                    r["relevance"],
                    "yes" if r["selected"] else "no",
                    ";".join(r["types"]),
                    ";".join(r["stages"]),
                    ";".join(r["properties"]),
                    r["read_depth"],
                    r["_file"],
                ]
            )
    return 1 if problems else 0


if __name__ == "__main__":
    raise SystemExit(main())
