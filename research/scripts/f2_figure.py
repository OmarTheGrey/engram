"""Figure F2: E1's paired difference, C4 minus C5, against each model's total and active parameters.

Usage:
    uv run python -P research/scripts/f2_figure.py --config research/configs/f2-figure.json \\
        --out research/results/h4-f2-figure.svg [--deviation docs/log/<entry>.md]

The config names E1's table (`table`, the output of research/scripts/instruction_arm.py), the saved
model listing the parameter counts are read from (`listing`, OpenRouter's model list as card PC11
saved it on 2026-12-13), and the models (`models`: each one's session label, the listing's id, its
total and active parameters in billions, the listing's own words that state them (`evidence`) and
how its active count is known (`active_basis`)). Every count is checked against the listing before
anything is drawn: each is a JSON number (a string such as "35", or true, is refused rather than
coerced); the evidence must be the listing's words for that model (its description or its Hugging
Face id) and must hold each count as `<n>B`, matched whole (not preceded by a digit, a decimal
point or a comma, so a dropped leading digit is never read inside a larger count). Each count is
then tied to its role: the total is at least the active count, and the two are equal only when
`active_basis` says the model is dense ("dense, as stated", or "taken as dense: <why>" with a
reason after the colon); a model whose basis is "stated" must have more total than active
parameters, and a dense one equal counts. The evidence may state no other count, so with two
different counts the larger is the total and the smaller the active. So a single typo (a total
typed as the active count, 30 for 3 with its trailing zero dropped, or two counts swapped) is
refused (AGENTS.md rule 9).

What is not checked: the roles hold given the evidence and the basis as the config's author wrote
them. Nothing checks that the evidence is the longest phrase of the listing that states the counts,
nor that the basis is true: a coordinated rewrite of the counts, the evidence and the basis
together (a shorter substring stating one count, with "dense, as stated" or a "taken as dense:"
reason) passes, and the reason after "taken as dense: " is read for being there, not for what it
says. Those three fields are reviewed by a person (card GV52, after PC14's final review).

Two panels share the difference axis: on the left against total parameters, on the right against
active parameters, each on a log scale. Each model is one mark: its paired mean difference with its
registered interval, the cluster-level bound by episode; a model whose difference is unsupported
(fewer than 30 effective episodes) is drawn hollow with its interval on the items, dashed and
labelled as assuming independent items. A circle marks reasoning off, a diamond any other
reasoning configuration (the provider's default effort). Marks are numbered and the legend gives
each model's figure; every model stands apart and none is pooled. The caption states that E1
decides nothing, C4's bias (read from the table) and H1's C3 minus C4 on M1.

The figure is SVG written by hand, byte-stable by construction (as research/scripts/h1_figure.py):
fixed element order, fixed number formats, no time, no absolute path, a fixed font stack, and the
table's sha256 in its `desc`, beside the freeze's combined sha256 of the analysis code it ran and
its hold (the freeze as research/scripts/h1_table.py checks it). A figure drawn from any table but
the committed one never goes into research/results/ (`check_destination`).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any
from xml.sax.saxutils import escape

from analysis.freeze import EXPLORATORY, config_path_of, freeze_record
from analysis.partner import check_same_analysis
from scripts.results_io import REPO, load_config

TABLE_SCHEMA = "h4-instruction-arm/1"
RESULTS = "research/results"
COMMITTED_TABLE = "research/results/h4-instruction-arm.json"

WIDTH = 760
PLOT_TOP = 92.0
PLOT_BOTTOM = 312.0
PANELS = ((80.0, 360.0), (440.0, 720.0))
X_RANGE = (1.0, 200.0)
X_TICKS = (1, 3, 10, 30, 100)
DODGE = 3.0
LINE = 13.0
WRAP = 118

FONT = "DejaVu Sans, Arial, Helvetica, sans-serif"
INK = "#0b0b0b"
INK_2 = "#52514e"
MUTED = "#c3c2b7"
SURFACE = "#fcfcfb"
MARK = "#2a78d6"


def _n(x: float) -> str:
    """A coordinate: two decimals, no negative zero."""
    text = f"{x:.2f}"
    return "0.00" if text == "-0.00" else text


def _v(x: float) -> str:
    """A difference: signed, three decimals, no negative zero."""
    text = f"{x:+.3f}"
    return "+0.000" if text == "-0.000" else text


def _text(
    x: float,
    y: float,
    body: str,
    *,
    size: int = 11,
    anchor: str = "start",
    fill: str = INK,
    weight: str = "normal",
) -> str:
    return (
        f'<text x="{_n(x)}" y="{_n(y)}" font-size="{size}" text-anchor="{anchor}" '
        f'fill="{fill}" font-weight="{weight}">{escape(body)}</text>'
    )


def _line(
    x1: float,
    y1: float,
    x2: float,
    y2: float,
    stroke: str,
    width: float = 1.0,
    *,
    dash: bool = False,
) -> str:
    extra = ' stroke-dasharray="4 3"' if dash else ""
    return (
        f'<line x1="{_n(x1)}" y1="{_n(y1)}" x2="{_n(x2)}" y2="{_n(y2)}" '
        f'stroke="{stroke}" stroke-width="{width:g}"{extra}/>'
    )


def _wrap(text: str, width: int = WRAP) -> list[str]:
    lines: list[str] = []
    current = ""
    for word in text.split():
        if current and len(current) + 1 + len(word) > width:
            lines.append(current)
            current = word
        else:
            current = f"{current} {word}" if current else word
    if current:
        lines.append(current)
    return lines


def _count(x: float) -> str:
    return f"{x:g}B"


def _states(evidence: str, value: float) -> bool:
    """Whether the evidence states the count as a whole number: `<n>B` not preceded by a digit,
    a decimal point or a comma, so a dropped leading digit is refused ("20B" is not read inside
    "120B", nor "45B" inside "2.45B", nor "200B" inside "1,200B")."""
    return re.search(rf"(?<![\d.,]){re.escape(_count(value))}", evidence) is not None


def _stated(evidence: str) -> set[float]:
    """Every count the evidence states as `<n>B`, read whole as `_states` reads one."""
    return {float(n) for n in re.findall(r"(?<![\d.,])(\d+(?:\.\d+)?)B", evidence)}


DENSE = ("dense, as stated", "taken as dense: ")


def _roles(label: str, total: float, active: float, basis: str, evidence: str) -> None:
    """Tie each count to its role: the total at least the active count, equal only for a dense
    model, and no count stated but these two."""
    dense = basis == DENSE[0] or basis.startswith(DENSE[1])
    if basis.startswith(DENSE[1]) and not basis[len(DENSE[1]) :].strip():
        raise ValueError(
            f"{label}: active_basis {basis!r} gives no reason; a basis taken as dense names why: "
            f"write '{DENSE[1]}<why>'"
        )
    if not dense and basis != "stated":
        raise ValueError(
            f"{label}: active_basis {basis!r} is none of 'stated', {DENSE[0]!r} or "
            f"'{DENSE[1]}<why>'"
        )
    if active > total:
        raise ValueError(
            f"{label}: more active than total parameters ({_count(active)} of {_count(total)})"
        )
    if dense and active != total:
        raise ValueError(
            f"{label}: a dense model has one count, not {_count(total)} and {_count(active)}"
        )
    if not dense and active == total:
        raise ValueError(
            f"{label}: equal counts ({_count(total)}) for a model whose active_basis is 'stated'; "
            "only a dense model's counts are equal"
        )
    other = _stated(evidence) - {total, active}
    if other:
        raise ValueError(
            f"{label}: the evidence {evidence!r} also states "
            f"{', '.join(_count(x) for x in sorted(other))}, so its roles are not fixed"
        )


def checked_models(config: Mapping[str, Any]) -> list[dict[str, Any]]:
    """The config's models, each count checked against the saved listing's own words."""
    path = REPO / str(config["listing"])
    data = json.loads(path.read_text(encoding="utf-8"))
    listed = data["data"] if isinstance(data, Mapping) else data
    entries = {str(e["id"]): e for e in listed}
    out = []
    for m in config["models"]:
        entry = entries.get(str(m["listing_id"]))
        if entry is None:
            raise ValueError(f"{m['label']}: {m['listing_id']} is not in {config['listing']}")
        words = f"{entry.get('hugging_face_id') or ''} {entry.get('description') or ''}"
        evidence = str(m["evidence"])
        if evidence not in words:
            raise ValueError(
                f"{m['label']}: the evidence {evidence!r} is not the listing's words for "
                f"{m['listing_id']} ({config['listing']})"
            )
        for name in ("total_b", "active_b"):
            value = m.get(name)
            # A JSON number only: float() would take the string "35", and True is an int in Python.
            if isinstance(value, bool) or not isinstance(value, int | float):
                raise ValueError(
                    f"{m['label']}: {name} must be a number, not {value!r} ({type(value).__name__})"
                )
        total, active = float(m["total_b"]), float(m["active_b"])
        for name, value in (("total", total), ("active", active)):
            if not _states(evidence, value):
                raise ValueError(
                    f"{m['label']}: its {name} count {_count(value)} is not stated by the "
                    f"evidence {evidence!r}"
                )
        _roles(str(m["label"]), total, active, str(m["active_basis"]), evidence)
        out.append(
            {
                "label": str(m["label"]),
                "listing_id": str(m["listing_id"]),
                "total_b": int(total) if total.is_integer() else total,
                "active_b": int(active) if active.is_integer() else active,
                "evidence": evidence,
                "active_basis": str(m["active_basis"]),
            }
        )
    return out


def _difference(model: Mapping[str, Any]) -> tuple[float, float, float, bool] | None:
    """The judge's C4 minus C5: mean, low, high and whether the interval is the registered one."""
    diff = model["judge"]["c4_minus_c5"]
    if diff is None:
        return None
    if diff["supported"] and diff["interval"] is not None:
        interval = diff["interval"]
        return float(diff["mean"]), float(interval["low"]), float(interval["high"]), True
    items = diff["tango_items"]
    return float(diff["mean"]), float(items["low"]), float(items["high"]), False


def _y_range(values: Sequence[tuple[float, float, float, bool]]) -> tuple[float, float]:
    """The difference axis: zero and every interval drawn, padded to a twentieth."""
    low = min([0.0, *(v[1] for v in values)])
    high = max([0.0, *(v[2] for v in values)])
    low = math.floor(low * 20.0 - 1e-9) / 20.0 if low < 0 else 0.0
    high = math.ceil(high * 20.0 - 1e-9) / 20.0 if high > 0 else 0.0
    if high - low < 0.1:
        high = low + 0.1
    return max(-1.0, low), min(1.0, high)


def _ticks(low: float, high: float) -> list[float]:
    step = 0.05 if high - low <= 0.3 else 0.1 if high - low <= 0.8 else 0.25
    first = math.ceil(low / step - 1e-9)
    last = math.floor(high / step + 1e-9)
    return [k * step for k in range(first, last + 1)]


def _mark(x: float, y: float, k: int, *, reasoning_off: bool, registered: bool) -> str:
    fill = MARK if registered else SURFACE
    if reasoning_off:
        shape = (
            f'<circle cx="{_n(x)}" cy="{_n(y)}" r="5" fill="{fill}" stroke="{MARK}" '
            'stroke-width="1.5"/>'
        )
    else:
        corners = ((x, y - 6.5), (x + 6.5, y), (x, y + 6.5), (x - 6.5, y))
        points = " ".join(f"{_n(px)},{_n(py)}" for px, py in corners)
        shape = f'<polygon points="{points}" fill="{fill}" stroke="{MARK}" stroke-width="1.5"/>'
    # Odd marks are numbered on their right and even ones on their left, so close marks are legible.
    side, anchor = (8.0, "start") if k % 2 else (-8.0, "end")
    number = _text(x + side, y - 6.0, str(k), size=9, anchor=anchor, fill=INK_2)
    return f'<g class="model">{shape}{number}</g>'


def _freeze_line(freeze: Mapping[str, Any] | None) -> str:
    if freeze is None:
        return "No freeze record."
    held = freeze.get("held_to")
    combined = freeze["analysis_sha256"]
    sha = (freeze.get("commit") or {}).get("sha")
    commit = f"last changed in commit {sha}" if sha else "no commit named"
    hold = f"held to the milestone {held}" if held else str(freeze.get("reason"))
    return f"Analysis code combined sha256 {combined}, {commit}; {hold}."


def _contrast(table: Mapping[str, Any]) -> str:
    on_h1 = (table.get("c3_minus_c4_on_m1") or {}).get("on_h1_items")
    if on_h1 is None:
        return "H1's C3 minus C4 on M1: no rows."
    registered = on_h1["interval"] is not None
    interval = on_h1["interval"] if registered else on_h1["tango_items"]
    label = "cluster-level bound" if registered else "on the items, assuming independent items"
    return (
        f"H1's C3 minus C4 on M1, beside it: {_v(float(on_h1['mean']))} "
        f"[{_v(float(interval['low']))}, {_v(float(interval['high']))}] ({label}), "
        f"n = {on_h1['n']} on H1's checkpoints."
    )


def render(config: Mapping[str, Any], *, freeze: Mapping[str, Any] | None = None) -> str:
    """The SVG of figure F2 from the config (see the module docstring); `freeze` is the freeze
    record the script ran under, whose combined sha256, commit and hold the `desc` states. The
    table must be one the same analysis made, or held to the same milestone
    (`analysis.partner.check_same_analysis`); a table held to none says so on the figure."""
    table_path = Path(str(config["table"]))
    table_path = table_path if table_path.is_absolute() else REPO / table_path
    raw = table_path.read_bytes()
    table = json.loads(raw.decode("utf-8"))
    if table.get("schema") != TABLE_SCHEMA:
        raise ValueError(f"{config['table']}: F2 is drawn from an {TABLE_SCHEMA} table")
    if freeze is not None:
        check_same_analysis(str(config["table"]), table.get("freeze"), freeze, "the figure")
    sizes = {m["label"]: m for m in checked_models(config)}
    rows = []
    for k, model in enumerate(table["models"], start=1):
        if model["model"] not in sizes:
            raise ValueError(f"{model['model']}: no parameter counts in the figure's config")
        rows.append((k, model, sizes[model["model"]], _difference(model)))
    low, high = _y_range([r[3] for r in rows if r[3] is not None])
    span = PLOT_BOTTOM - PLOT_TOP

    def y_of(v: float) -> float:
        return PLOT_BOTTOM - (v - low) / (high - low) * span

    def x_of(panel: tuple[float, float], billions: float) -> float:
        a, b = math.log10(X_RANGE[0]), math.log10(X_RANGE[1])
        return panel[0] + (math.log10(billions) - a) / (b - a) * (panel[1] - panel[0])

    digest = hashlib.sha256(raw.replace(b"\r\n", b"\n")).hexdigest()
    seeds = ", ".join(str(s) for s in table["seeds"])
    body: list[str] = [
        _text(
            PANELS[0][0],
            28.0,
            "F2. Instruction (C4) minus enforcement (C5), per model",
            size=14,
            weight="bold",
        ),
        _text(
            PANELS[0][0],
            48.0,
            f"Violation rate by the judge on the first {table['items']} checkpoints of H4's draw, "
            f"seed {seeds}; estimation only, E1 decides nothing.",
            size=11,
            fill=INK_2,
        ),
    ]
    if table.get(EXPLORATORY):
        body.append(
            _text(
                PANELS[0][0],
                64.0,
                "Exploratory: held to no freeze, so nothing shows the analysis was fixed in "
                "advance.",
                size=11,
                fill=INK_2,
            )
        )
    n = len(rows)
    panels = (
        (PANELS[0], "total_b", "total parameters (billions, log scale)"),
        (PANELS[1], "active_b", "active parameters (billions, log scale)"),
    )
    for side, (panel, key, title) in enumerate(panels):
        body.append(f'<g id="panel-{key}">')
        for t in _ticks(low, high):
            zero = abs(t) < 1e-12
            body.append(
                _line(
                    panel[0],
                    y_of(t),
                    panel[1],
                    y_of(t),
                    INK_2 if zero else MUTED,
                    0.8 if zero else 0.5,
                )
            )
            if side == 0:
                body.append(
                    _text(
                        panel[0] - 6.0,
                        y_of(t) + 4.0,
                        f"{t:+.2f}",
                        size=10,
                        anchor="end",
                        fill=INK_2,
                    )
                )
        body.append(_line(panel[0], PLOT_BOTTOM, panel[1], PLOT_BOTTOM, INK_2))
        for tick in X_TICKS:
            x = x_of(panel, float(tick))
            body.append(_line(x, PLOT_BOTTOM, x, PLOT_BOTTOM + 4.0, INK_2))
            body.append(
                _text(x, PLOT_BOTTOM + 16.0, str(tick), size=10, anchor="middle", fill=INK_2)
            )
        middle = (panel[0] + panel[1]) / 2.0
        body.append(_text(middle, PLOT_BOTTOM + 34.0, title, size=11, anchor="middle"))
        for k, model, size, diff in rows:
            if diff is None:
                continue
            mean, lo, hi, registered = diff
            x = x_of(panel, float(size[key])) + (k - 1 - (n - 1) / 2.0) * DODGE
            body.append(_line(x, y_of(lo), x, y_of(hi), MARK, 1.5, dash=not registered))
            off = str(model["reasoning"] or "").startswith("off")
            body.append(_mark(x, y_of(mean), k, reasoning_off=off, registered=registered))
        body.append("</g>")
    body.append(_text(PANELS[0][0] - 52.0, PLOT_TOP - 10.0, "C4 minus C5", size=10, fill=INK_2))

    y = PLOT_BOTTOM + 60.0
    for k, model, size, diff in rows:
        basis = "" if size["active_basis"] == "stated" else f", {size['active_basis']}"
        lead = (
            f"{k}. {model['name']} ({_count(float(size['total_b']))} total, "
            f"{_count(float(size['active_b']))} active{basis}), reasoning {model['reasoning']}: "
        )
        if diff is None:
            tail = "no paired figure (" + (model["unsupported"] or "no sessions") + ")"
        else:
            mean, lo, hi, registered = diff
            entry = model["judge"]["c4_minus_c5"]
            tail = f"{_v(mean)} [{_v(lo)}, {_v(hi)}], n = {entry['n']}"
            if not registered:
                tail += (
                    f", unsupported ({float(entry['effective_clusters']):.1f} effective "
                    "episodes): the interval on the items, assuming independent items"
                )
        for line in _wrap(lead + tail):
            body.append(_text(PANELS[0][0], y, line, size=10))
            y += LINE
    y += 6.0
    caption = [
        "Whisker: the registered interval, the cluster-level bound by episode. Hollow and dashed: "
        "unsupported (fewer than 30 effective episodes). Circle: reasoning off; diamond: another "
        f"reasoning configuration. Marks are dodged by up to {_n((n - 1) / 2.0 * DODGE)} px so "
        "none hides another; every model stands apart and none is pooled.",
        f"Bias: {table['bias']['statement']}.",
        _contrast(table),
    ]
    for paragraph in caption:
        for line in _wrap(paragraph):
            body.append(_text(PANELS[0][0], y, line, size=10, fill=INK_2))
            y += LINE
        y += 3.0
    height = math.ceil(y + 12.0)
    head = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{WIDTH}" height="{height}" '
        f'viewBox="0 0 {WIDTH} {height}" font-family="{FONT}" role="img" '
        'aria-labelledby="f2-title f2-desc">',
        '<title id="f2-title">Figure F2: C4 minus C5 per model against model size</title>',
        f'<desc id="f2-desc">Drawn from {escape(table_path.name)}, sha256 {digest}. '
        f"{escape(_freeze_line(freeze))} Estimation only: E1 decides nothing.</desc>",
        f'<rect x="0" y="0" width="{WIDTH}" height="{height}" fill="{SURFACE}"/>',
    ]
    return "\n".join([*head, *body, "</svg>"]) + "\n"


def check_destination(table: Path, out: Path) -> None:
    """Refuse a figure of any other table written into research/results/."""
    results = (REPO / RESULTS).resolve()
    if results in out.resolve().parents and table.resolve() != (REPO / COMMITTED_TABLE).resolve():
        raise ValueError(
            f"{out}: a figure drawn from {table} is not a result and is never written under "
            f"research/results; only {COMMITTED_TABLE} draws the committed F2"
        )


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--deviation", type=Path, default=None)
    args = parser.parse_args(argv)
    config = load_config(args.config)
    table = Path(str(config["table"]))
    check_destination(table if table.is_absolute() else REPO / table, args.out)
    freeze = freeze_record(deviation=args.deviation, config_path=config_path_of(args.config))
    svg = render(config, freeze=freeze)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_bytes(svg.encode("utf-8"))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
