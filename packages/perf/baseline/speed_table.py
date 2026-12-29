"""Card GV59b: how long everything Engram does takes, from a run's samples.

Usage:
    uv run python packages/perf/baseline/speed_table.py            # the table and docs/speed.md
    uv run python packages/perf/baseline/speed_table.py --check    # fails when the page is stale
    uv run python packages/perf/baseline/speed_table.py --adopt .engram/speed/reduced.jsonl

It is an engineering baseline and no result: it is beside the harness and not under
research/results, and no MANIFEST row names it, since a `gv-` row that serves no hypothesis
is let in only when the pre-registration or a proposal names its file. Once one does,
`--out research/results/gv-speed.json` writes it there.

Timings are not byte-stable, so the work is split in two (AGENTS.md rule 9). `make
speed` (packages/perf/src/run) times the entries of the inventory and writes one record
a cell; `--adopt` copies a finished run's file to the config's `samples`, which is
committed. This script computes the table from the files beside it and nothing else, so it
gives the same bytes on any later commit, whatever the product has become: only adding
samples is refused then (packages/perf/src/run/samples.ts). The table is wholly theirs and
is not committed; docs/speed.md, written between that file's markers, carries its sha256
(research/tests/test_speed_table.py).

What a row says:

- the median, the 95th and 99th percentiles and the worst of its samples, a percentile
  only when the samples support it (the config's `support`: one of them at or past it),
  linear between the closest ranks as perf_budget.py's are;
- a verdict against its class's limits: `over` when a supported percentile is past its
  limit, or when an unsupported one must be because the median is; `within` only when
  every percentile the class names is supported and inside; else `undecided`;
- `time_lost_s`: the runs a day the config assumes, times how far the judged time (the
  tightest limit's percentile, or the median where that is not supported) is past its
  limit. It ranks the work and is no measurement of anyone's use;
- its main cause: the largest part of its profiled run, waiting among them, and Engram's
  function that part was in. Where the profile kept its functions by cause, that is read;
  of an older one a function is named only when it must hold half of the cause, whatever
  else it called, and else none is;
- of work over a whole log, which has no limit of its own, whether its first output came
  within the config's `first_output_ms`: a verdict apart.

A row whose machine was in use says so: each cell's record holds what every other
process used while it ran, judged again here under the quiet limits. No figure of the
table is from a quiet machine unless `quiet` says it.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

from scripts.perf_budget import percentile
from scripts.results_io import REPO, dumps_result, load_config, sha256_file, write_result

CONFIG = Path(__file__).resolve().with_name("speed-budget.json")
PERCENTILES = {"p50": 50.0, "p95": 95.0, "p99": 99.0}


def read_samples(path: Path) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """The header and the records of a samples file; one with no header first is refused."""
    lines = [json.loads(x) for x in path.read_text(encoding="utf-8").splitlines() if x]
    if not lines or lines[0].get("record") != "header":
        raise ValueError(f"{path}: the first line is not a header")
    keys = [r["key"] for r in lines[1:]]
    if len(set(keys)) != len(keys):
        raise ValueError(f"{path}: a cell is there twice")
    return lines[0], lines[1:]


def figures(samples: Sequence[float], support: Mapping[str, int]) -> dict[str, Any] | None:
    """The count, the percentiles the samples support, and the worst; None for no samples."""
    if not samples:
        return None
    ordered = sorted(float(s) for s in samples)
    out: dict[str, Any] = {"n": len(ordered), "worst_ms": ordered[-1]}
    for name, q in PERCENTILES.items():
        if len(ordered) >= support[name]:
            out[f"{name}_ms"] = percentile(ordered, q)
    return out


def judge(
    limits: Mapping[str, float], samples: Sequence[float], support: Mapping[str, int]
) -> tuple[str, float | None]:
    """The verdict of a row, and how many milliseconds past its limit it is (0 when not)."""
    if not limits:
        return "no limit", None
    if not samples:
        return "undecided", None
    ordered = sorted(float(s) for s in samples)
    middle = percentile(ordered, 50.0)
    verdict = "within"
    past = 0.0
    for name, limit in limits.items():
        supported = len(ordered) >= support[name]
        at = percentile(ordered, PERCENTILES[name]) if supported else middle
        if at > limit:
            past = max(past, at - limit)
        elif not supported and verdict == "within":
            verdict = "undecided"
    return ("over", past) if past > 0 else (verdict, 0.0)


def frequency(rules: Sequence[Mapping[str, Any]], entry: str) -> Mapping[str, Any]:
    """The first rule an entry's id matches."""
    for rule in rules:
        if re.search(str(rule["match"]), entry):
            return rule
    raise ValueError(f"no frequency rule matches {entry}")


def is_quiet(limits: Mapping[str, Any], load: Mapping[str, Any]) -> bool:
    """Whether every other process together stayed under the limits while a cell ran."""
    return (
        float(load["seconds"]) > 0
        and float(load["other_mean"]) <= float(limits["other_cores_mean_max"])
        and float(load["other_worst"]) <= float(limits["other_cores_worst_second_max"])
    )


def main_cause(breakdown: Mapping[str, Any] | None) -> dict[str, Any] | None:
    """A profiled run's largest cause, its share, and Engram's function that cause was in."""
    if breakdown is None:
        return None
    causes = {k: float(v) for k, v in breakdown["causes"].items()}
    whole = sum(causes.values())
    if whole <= 0:
        return None
    name = max(sorted(causes), key=lambda k: causes[k])
    spent = causes[name]
    out = {"cause": name, "ms": spent, "share": spent / whole, "at": None}
    if name == "waiting":
        return out
    if "by" in breakdown:
        held = [(u["at"], float(u["ms"])) for u in breakdown["by"].get(name, [])]
    else:
        # A function's time holds other causes too: only what they cannot fill is this one's.
        others = whole - causes.get("waiting", 0.0) - spent
        held = [(u["at"], float(u["ms"]) - others) for u in breakdown.get("under") or []]
    # The database's own functions are under every statement: who asked for it says more.
    # Callers come first and hold what they call: the last that still has half says most.
    near = [at for at, ms in held if ms >= spent / 2 and "/core/src/db/" not in at]
    return {**out, "at": near[-1] if near else None}


PLACE = ("size", "backend", "store")


def row(
    config: Mapping[str, Any], quiet: Mapping[str, Any], r: Mapping[str, Any]
) -> dict[str, Any]:
    """One cell's row of the table."""
    support = config["support"]
    limits = config["limits_ms"][r["class"]]
    samples = r["samples_ms"]
    verdict, past = judge(limits, samples, support)
    rule = frequency(config["frequency"]["rules"], r["entry"])
    out: dict[str, Any] = {
        "entry": r["entry"],
        "surface": r["surface"],
        "class": r["class"],
        "frozen": r["frozen"],
        **{k: r[k] for k in PLACE},
        "until": r["until"],
        "time": figures(samples, support),
        "verdict": verdict,
        "past_limit_ms": past,
        "runs_a_day": rule["per_day"],
        "time_lost_s": None if past is None else past * float(rule["per_day"]) / 1000,
        "mended_harness": "harness" in r,
        "taken_again": "beyond" in r,
        "quiet": is_quiet(quiet, r["load"]),
        "load": r["load"],
        "cost": r.get("cost", {}),
        "counts": {k: v for k, v in r.get("counts", {}).items() if k != "top_sql"},
        "breakdown": None,
        "main_cause": main_cause(r.get("breakdown")),
        "missing": r.get("missing", {}),
    }
    for name in ("cold", "first", "settled", "direct"):
        if r.get(f"{name}_ms"):
            out[name] = figures(r[f"{name}_ms"], support)
    if r.get("breakdown"):
        b = r["breakdown"]
        out["breakdown"] = {"wall_ms": b["wall_ms"], "causes": b["causes"], "under": b["under"]}
    top = (r.get("counts") or {}).get("top_sql")
    if top:
        out["top_sql"] = top[:3]
    if r["class"] == "whole":
        first = figures(r.get("first_ms") or samples, support) or {}
        at = first.get("p50_ms", first.get("worst_ms"))
        limit = float(config["first_output_ms"])
        if at is not None:
            out["first_output"] = {"ms": at, "verdict": "within" if at <= limit else "over"}
    return out


def not_timed(config: Mapping[str, Any], records: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    """The plan's cells with no record, by surface: a run stopped before them."""
    path = REPO / config["planned"]
    planned = json.loads(path.read_text(encoding="utf-8")) if path.exists() else []
    held = {r["key"] for r in records}
    # A group's screen that gave way to its next is no gap: another of the group was timed.
    left = [k for k in planned if k not in held and not k.startswith("tui/")]
    by: dict[str, int] = {}
    for key in left:
        surface = key.split("/")[0]
        by[surface] = by.get(surface, 0) + 1
    return {"cells": len(left), "by_surface": by, "keys": left}


def took(cells: Sequence[Mapping[str, Any]]) -> list[dict[str, Any]]:
    """How long each surface of each backend took, and what others used."""
    by: dict[tuple[str, str], list[Mapping[str, Any]]] = {}
    for r in cells:
        by.setdefault((r["backend"] or "no log", r["surface"]), []).append(r)
    return [
        {
            "backend": backend,
            "surface": surface,
            "cells": len(of),
            "minutes": sum(float(r["took_s"]) for r in of) / 60,
            "other_mean_cores": sum(float(r["load"]["other_mean"]) for r in of) / len(of),
            "other_mean_most": max(float(r["load"]["other_mean"]) for r in of),
            "other_worst_second": max(float(r["load"]["other_worst"]) for r in of),
        }
        for (backend, surface), of in sorted(by.items())
    ]


def again(rows: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    """The cells taken after the run was done, and what others used beside them."""

    def mean(of: Sequence[Mapping[str, Any]]) -> float:
        return sum(float(r["load"]["other_mean"]) for r in of) / max(1, len(of))

    these = [r for r in rows if r["taken_again"]]
    return {
        "cells": len(these),
        "other_mean_cores": mean(these),
        "other_mean_cores_of_the_rest": mean([r for r in rows if not r["taken_again"]]),
    }


def ranked(rows: Sequence[Mapping[str, Any]], frozen: bool) -> list[dict[str, Any]]:
    """The rows past their limit by time lost, an entry once, at its worst place."""
    worst: dict[str, Mapping[str, Any]] = {}
    for r in rows:
        if (r["frozen"] is not None) != frozen or r["verdict"] != "over":
            continue
        held = worst.get(r["entry"])
        if held is None or r["time_lost_s"] > held["time_lost_s"]:
            worst[r["entry"]] = r
    order = sorted(worst.values(), key=lambda r: (-r["time_lost_s"], r["entry"]))
    keep = (
        "entry",
        "class",
        *PLACE,
        "time",
        "past_limit_ms",
        "runs_a_day",
        "time_lost_s",
        "main_cause",
    )
    return [{"rank": i + 1, **{k: r[k] for k in keep}} for i, r in enumerate(order)]


def partitions(config: Mapping[str, Any], records: Sequence[Mapping[str, Any]]) -> list[Any]:
    """The guard by partitions: each row's times, and what a word more adds to one."""
    out = []
    medians: dict[tuple[Any, ...], float] = {}
    for r in records:
        time = figures(r["samples_ms"], config["support"])
        assert time is not None
        medians[(r["size"], r["backend"], r["partitions"], r["words"])] = time["p50_ms"]
        keep = ("size", "backend", "partitions", "words", "counts", "load")
        out.append({**{k: r[k] for k in keep}, "time": time})
    for r in out:
        one = medians.get((r["size"], r["backend"], r["partitions"], 1))
        if r["words"] > 1 and one is not None:
            r["ms_a_word"] = (r["time"]["p50_ms"] - one) / (r["words"] - 1)
    return sorted(out, key=lambda r: (r["backend"] != "sqlite", r["partitions"], r["words"]))


def build(config: Mapping[str, Any], samples: Path) -> dict[str, Any]:
    header, records = read_samples(samples)
    quiet = config["quiet_limits"]
    cells = [r for r in records if r["record"] == "cell"]
    rows = sorted(
        (row(config, quiet, r) for r in cells),
        key=lambda r: (r["entry"], str(r["backend"]) != "sqlite", str(r["size"]), str(r["store"])),
    )
    loads = [r["load"] for r in cells]
    quiet_cells = sum(1 for r in rows if r["quiet"])
    verdicts: dict[str, dict[str, int]] = {}
    for r in rows:
        of = verdicts.setdefault("frozen" if r["frozen"] else "govern", {})
        of[r["verdict"]] = of.get(r["verdict"], 0) + 1
    return {
        "name": config["name"],
        "card": config["card"],
        "hypothesis": config["hypothesis"],
        "status": config["status"],
        "plan": header["plan"],
        "identity": header["identity"],
        "samples_sha256": sha256_file(samples),
        "quiet": {
            "cells": len(rows),
            "quiet_cells": quiet_cells,
            "run_is_quiet": bool(rows) and quiet_cells == len(rows),
            "limits_status": quiet["status"],
            "other_mean_cores": sum(float(x["other_mean"]) for x in loads) / max(1, len(loads)),
            "other_worst_cores": max((float(x["other_worst"]) for x in loads), default=0.0),
        },
        "verdicts": verdicts,
        "ranked": {"govern": ranked(rows, False), "frozen": ranked(rows, True)},
        "rows": rows,
        "partitions": partitions(config, [r for r in records if r["record"] == "partitions"]),
        "refused": [
            {k: r[k] for k in ("entry", *PLACE, "why")} for r in records if r["record"] == "refused"
        ],
        "not_timed_yet": not_timed(config, records),
        "taken_again": again(rows),
        "took": took(cells),
        "budgets": {
            "classes": {
                k: {**config["budgets"][k], "limits_ms": limits}
                for k, limits in config["limits_ms"].items()
            },
            "first_output_ms": config["first_output_ms"],
        },
        "frequency": config["frequency"],
        "limits": config["limits"],
    }


def ms(value: float | None) -> str:
    if value is None:
        return ""
    return f"{value:.2f}" if value < 10 else f"{value:.1f}" if value < 100 else f"{value:,.0f}"


def _table(head: Sequence[str], lines: Sequence[Sequence[str]]) -> str:
    return "\n".join(
        ["| " + " | ".join(head) + " |", "|" + "---|" * len(head)]
        + ["| " + " | ".join(line) + " |" for line in lines]
    )


def middle(time: Mapping[str, Any]) -> str:
    """The median, or, of fewer than three samples, the slowest with how many there were."""
    if "p50_ms" in time:
        return ms(time["p50_ms"])
    return f"{ms(time['worst_ms'])} ({'one sample' if time['n'] == 1 else 'two samples'})"


def _where(r: Mapping[str, Any]) -> str:
    return ", ".join(str(r[k]) for k in ("backend", "store") if r[k] is not None)


def document(result: Mapping[str, Any]) -> dict[str, str]:
    """docs/speed.md's generated parts, by the name of their markers."""
    q = result["quiet"]
    identity = result["identity"]
    state = (
        "Every cell was taken on a quiet machine."
        if q["run_is_quiet"]
        else f"A baseline taken on a PC in use, never a quiet run: {q['quiet_cells']} of "
        f"{q['cells']} cells were within the quiet limits. Other processes used "
        f"{q['other_mean_cores']:.1f} of its {identity['cores']} cores on average "
        f"over the cells and {q['other_worst_cores']:.1f} in the worst second."
    )
    late = result["taken_again"]
    if late["cells"]:
        state += (
            f" {late['cells']} cells were taken again once the run was done, by a harness that "
            f"also looks for a refusal on the screen, beside {late['other_mean_cores']:.1f} cores "
            f"of other work on average where the rest had "
            f"{late['other_mean_cores_of_the_rest']:.1f}."
        )
    condition = (
        f"{state} {identity['cpu']}, {identity['os']}, Node {identity['node']}. Samples "
        f"`{result['samples_sha256'][:12]}`."
    )

    def rank(of: str) -> str:
        lines = []
        for r in result["ranked"][of]:
            cause = r["main_cause"]
            said = "" if cause is None else f"{cause['cause']}, {cause['share'] * 100:.0f} per cent"
            lines.append(
                [
                    str(r["rank"]),
                    f"`{r['entry']}`",
                    _where(r),
                    middle(r["time"]),
                    ms(r["past_limit_ms"]),
                    f"{r['runs_a_day']:,}",
                    f"{r['time_lost_s']:,.1f}",
                    said,
                    "" if cause is None or cause["at"] is None else f"`{cause['at']}`",
                ]
            )
        head = [
            "",
            "entry",
            "where",
            "ms",
            "ms over",
            "runs a day",
            "s lost a day",
            "main cause",
            "at",
        ]
        return _table(head, lines) if lines else "None is over its budget."

    def rows(frozen: bool) -> str:
        lines = []
        for r in result["rows"]:
            if (r["frozen"] is not None) != frozen:
                continue
            t = r["time"]
            lines.append(
                [
                    f"`{r['entry']}`",
                    _where(r),
                    r["class"],
                    *(ms(t.get(k)) for k in ("p50_ms", "p95_ms", "p99_ms", "worst_ms")),
                    str(t["n"]) + ("*" if r["mended_harness"] else ""),
                    f"{r['load']['other_mean']:.1f}",
                    f"first output {r['first_output']['verdict']}"
                    if "first_output" in r
                    else r["verdict"],
                ]
            )
        head = [
            "entry",
            "where",
            "class",
            "median",
            "p95",
            "p99",
            "worst",
            "samples",
            "others' cores",
            "verdict",
        ]
        return _table(head, lines)

    parts = _table(
        [
            "backend",
            "partitions",
            "words",
            "median",
            "p95",
            "p99",
            "ms a word",
            "statements",
            "rows",
        ],
        [
            [
                r["backend"],
                str(r["partitions"]),
                str(r["words"]),
                *(ms(r["time"].get(k)) for k in ("p50_ms", "p95_ms", "p99_ms")),
                ms(r["ms_a_word"]) if "ms_a_word" in r else "",
                str(r["counts"]["statements"]),
                str(r["counts"]["rows"]),
            ]
            for r in result["partitions"]
        ],
    )
    assumed = _table(
        ["entries", "runs a day", "why"],
        [
            [
                f"`{r['match']}`".replace("|", "\\|") if r["match"] else "the rest",
                f"{r['per_day']:,}",
                r["why"],
            ]
            for r in result["frequency"]["rules"]
        ],
    )
    budgets = _table(
        ["class", "what", "median", "p95", "p99", "beside them"],
        [
            [
                name,
                b["what"],
                *(f"{b['limits_ms'][p]:,}" if p in b["limits_ms"] else "" for p in PERCENTILES),
                b.get("also", ""),
            ]
            for name, b in result["budgets"]["classes"].items()
        ],
    )
    whole = sorted(
        (r for r in result["rows"] if "first_output" in r),
        key=lambda r: (-r["first_output"]["ms"], r["entry"]),
    )
    misses = sum(1 for r in whole if r["first_output"]["verdict"] == "over")
    first_output = (
        f"{misses} of the {len(whole)} rows give their first output later than "
        f"{result['budgets']['first_output_ms']:,} ms.\n\n"
        + _table(
            ["entry", "where", "first output", "verdict", "whole"],
            [
                [
                    f"`{r['entry']}`",
                    _where(r),
                    ms(r["first_output"]["ms"]),
                    r["first_output"]["verdict"],
                    middle(r["time"]),
                ]
                for r in whole
            ],
        )
    )
    spent = result["took"]
    long = _table(
        ["backend", "surface", "cells", "minutes", "others' cores", "most", "worst second"],
        [
            [r["backend"], r["surface"], str(r["cells"]), f"{r['minutes']:.1f}"]
            + [f"{r[k]:.1f}" for k in ("other_mean_cores", "other_mean_most", "other_worst_second")]
            for r in spent
        ],
    )
    hours = sum(float(r["minutes"]) for r in spent) / 60
    left = result["not_timed_yet"]
    yet = (
        "Every cell of the plan was reached."
        if left["cells"] == 0
        else f"{left['cells']} cells of the plan are not timed yet, the frozen products' entries: "
        "the run was stopped before them and goes on from there. They are not left out by plan. "
        "By surface: " + ", ".join(f"{k} {n}" for k, n in sorted(left["by_surface"].items())) + "."
    )
    refused = _table(
        ["entry", "where", "why"],
        [
            [f"`{r['entry']}`", _where(r), r["why"].replace("|", "/")[:200]]
            for r in result["refused"]
        ],
    )
    return {
        "condition": condition,
        "budgets": budgets,
        "first-output": first_output,
        "ranked": rank("govern"),
        "ranked-frozen": rank("frozen"),
        "frequency": assumed,
        "partitions": parts,
        "refused": refused if result["refused"] else "None.",
        "yet": yet,
        "took": f"{hours:.1f} hours in all.\n\n{long}",
        "rows": rows(False),
        "rows-frozen": rows(True),
    }


def fill_document(text: str, parts: Mapping[str, str]) -> str:
    """`text` with each generated part put between its markers; a missing marker is refused."""
    for name, body in parts.items():
        pattern = re.compile(rf"(<!-- speed:{name} -->\n).*?(<!-- /speed:{name} -->)", re.DOTALL)
        if not pattern.search(text):
            raise ValueError(f"docs/speed.md has no part {name}")
        text = pattern.sub(lambda m, b=body: f"{m[1]}{b}\n{m[2]}", text)  # type: ignore[misc]
    return text


def adopt(config: Mapping[str, Any], run: Path) -> None:
    """Copies a run's samples to the committed file; one with a torn last line is refused."""
    read_samples(run)
    target = REPO / config["samples"]
    target.parent.mkdir(parents=True, exist_ok=True)
    # What a refused screen showed may hold a path, and with it whose machine it was.
    text = re.sub(r"(Users\\+)[^\\\"]+", r"\1someone", run.read_text(encoding="utf-8"))
    target.write_text(text, encoding="utf-8", newline="\n")


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    parser.add_argument("--config", type=Path, default=CONFIG)
    parser.add_argument("--out", type=Path, help="another place for the table than the config's")
    parser.add_argument("--samples", type=Path, help="a samples file instead of the config's")
    parser.add_argument("--adopt", type=Path, help="copy a finished run's samples into place first")
    parser.add_argument("--check", action="store_true", help="fail when a file is stale")
    args = parser.parse_args(argv)
    config = load_config(args.config)
    if args.adopt is not None:
        adopt(config, args.adopt)
    result = build(config, args.samples or REPO / config["samples"])
    out = args.out or REPO / config["result"]
    text = dumps_result(result)
    page = REPO / config["document"]
    held = page.read_text(encoding="utf-8")
    # From the table's own bytes, so that the page and the file round alike.
    parts = document(json.loads(text))
    digest = hashlib.sha256(text.encode("utf-8")).hexdigest()
    parts["condition"] += f" The table's own sha256 is `{digest}`."
    filled = fill_document(held, parts)
    if args.check:
        if filled != held:
            print(f"{page} is stale: run packages/perf/baseline/speed_table.py", file=sys.stderr)
        return 0 if filled == held else 1
    write_result(out, result)
    page.write_text(filled, encoding="utf-8", newline="\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
