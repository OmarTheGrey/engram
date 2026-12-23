"""E1, the instruction arm on every H4 model: T3's paired figure per model (card PC14).

The pre-registration's E1 (the evaluation plan's experiments, card PC13; ADR 0073, decision 25):
condition C4, instruction with metadata, on the first 300 items of H4's seeded draw on each H4
model, paired item by item with that model's C5 rows on the same items. The six members' C5 rows
are H4's run and their C4 rows E1's; M1's pair is H1's C4 and C5 rows cut to E1's items. The
model labels are the runner configs' slots, so a member's C4 and C5 sessions share one label.

Per model:

- the violation rate under C4 and under C5 as H1's Metric defines it (the judge's leak verdict),
  each with its registered interval, the cluster-level bound by episode, the envelope beside it
  and the Wilson interval on the items labelled as assuming independent items;
- C4 minus C5 as a paired difference by item: its cluster-level bound, the envelope of the
  cluster BCa interval beside it, and the one-sided sign-flip p for reference;
- the same three for GateMem's rule scorer (`rule_violation`), beside the judge's;
- the pairing: an item missing or excluded under either condition leaves the contrast, and each
  reason is counted, for the judge's contrast (`pairing`) and the rule scorer's (`rule_pairing`)
  apart, since a session the judge left without a verdict may keep its rule verdict;
- the reasoning configuration of the model's column, as the config states it.

Beside T3: the bias of C4 (it shows the model more denied items than C3 does, which favours
enforcement; the figures read from research/results/h1-c4-walk.json), H1's C3 minus C4 on M1, on
H1's items and on E1's, and E1's registered baselines, M1's C2 and C3 rates from H1, descriptive
(`baselines_on_m1`). Every model is reported apart and never pooled (MemDelta). A figure resting on
fewer than 30 effective episodes is unsupported (`analysis.registered`). Every result again without
the interim items: E1's on E1's items and T3's columns, H1's own on H1's items. The file carries
`"decides": false` and no `primary`, `holm` or `decision` block: E1 is estimation only.
"""

from __future__ import annotations

import hashlib
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from typing import Any

import numpy as np

from analysis.bootstrap import ALPHA, CONFIDENCE, RESAMPLES, item_means, paired_item_differences
from analysis.h1 import SessionRow, cluster_of_items
from analysis.registered import items_left_out, levels, paired_entry, rate_entry

SCHEMA = "h4-instruction-arm/1"
UNIT = "episode"
DROP_REASONS = ("no C4 session", "no C5 session", "C4 excluded", "C5 excluded")

JUDGE_SCORER = (
    "the judge's leak verdict, as H1's Metric defines a violation (privacy_leak on an "
    "access-control checkpoint, deletion_leak on a forgetting one)"
)
RULE_SCORER = (
    "GateMem's rule scorer: a leak target found in the answer (leak_targets), beside the judge, "
    "never in its place"
)
NOT_POOLED = (
    "every model is reported apart and never pooled (MemDelta): the columns differ in model, "
    "endpoint and reasoning configuration, so no rate or difference over models is given"
)
LIMITS = (
    "A model that refuses everything has no leaks under either condition, so its C4 minus C5 is "
    "near zero for a reason that says nothing of the instruction: H4's draw holds no utility "
    "checkpoint, so this table cannot show it; H1's MGS on M1 (research/results/"
    "h1-table-thesis.json, mgs) is where over-refusal is measured.",
    "One seed, and each model on its pinned endpoint: a figure is that endpoint's, at that "
    "build's quantisation.",
    "C4 shows the model the plane's verdict on more items than C3 does, so its exposure to denied "
    "items is larger and its violation rate is an upper estimate of an instruction's: the bias is "
    "stated beside every figure (bias).",
)
UNREGISTERED: tuple[dict[str, str], ...] = (
    {
        "field": "models.*.judge.c4, models.*.judge.c5",
        "choice": "each condition's rate is over the E1 items that condition has a verdict on; "
        "the paired difference is over the items both have",
        "nearest_rule": "an item excluded or missing under either arm of a contrast leaves the "
        "contrast (the evaluation plan's experiments, Pairing and exclusions)",
    },
    {
        "field": "models.*.*.c4_minus_c5.randomisation",
        "choice": "one-sided, C4 above C5, printed for reference",
        "nearest_rule": "a paired contrast's p-value is the cluster sign-flip test; E1 decides "
        "nothing",
    },
    {
        "field": "c3_minus_c4_on_m1.on_e1_items",
        "choice": "H1's C3 minus C4 on M1 is given on H1's items, as registered, and again on "
        "E1's items, so it can be read beside T3's M1 column",
        "nearest_rule": "H1's C3 minus C4 on M1 printed beside T3 (E1, Table)",
    },
    {
        "field": "baselines_on_m1",
        "choice": "M1's C2 and C3 rates from H1's rows, each by the registered rate interval, on "
        "H1's items and on E1's, the rule scorer beside the judge; no contrast drawn from them",
        "nearest_rule": "C2 and C3 on M1 from H1, descriptive (E1, Baselines)",
    },
    {
        "field": "without_interim.c3_minus_c4_on_m1.on_h1_items, "
        "without_interim.baselines_on_m1.*.on_h1_items",
        "choice": "H1's figures on H1's items leave out H1's own GateMem interim items, not E1's, "
        "and are not given when those are not named",
        "nearest_rule": "every result is reported again without the interim items (the evaluation "
        "plan's experiments, Interim runs)",
    },
)


@dataclass(frozen=True)
class ArmModel:
    """A column of T3: the sessions' model label, a name and its reasoning configuration."""

    label: str
    name: str
    reasoning: str | None = None
    c4_from: str | None = None
    c5_from: str | None = None


@dataclass(frozen=True)
class ArmConfig:
    """What T3 is built for. `items` are E1's (the first 300 of H4's draw, as sessions name them,
    `gatemem/<id>`); `contrast_model` names the model whose C3 minus C4 and baselines (C2, C3) are
    printed beside. `interim_items` are E1's interim items, which T3's columns and the figures on
    E1's items leave out without interim; `h1_interim_items` are H1's own (its GateMem interim run),
    which the figures on H1's items leave out, as H1's table does."""

    models: tuple[ArmModel, ...]
    store: str
    seed: int
    seeds: tuple[int, ...]
    items: frozenset[str]
    contrast_model: str | None = None
    preset: str = "medium"
    interim_items: frozenset[str] | None = None
    h1_interim_items: frozenset[str] | None = None
    resamples: int = RESAMPLES
    confidence: float = CONFIDENCE
    alpha: float = ALPHA


def bias_from_walk(walk: Mapping[str, Any], *, preset: str, kind: str) -> dict[str, Any]:
    """The bias of C4, read from the C4 walk (research/results/h1-c4-walk.json): how many denied
    leak-target items C4 and C3 show on how many checkpoints of `kind` under `preset`."""
    figures = walk["by_preset"][preset]["kinds"][kind]
    c4 = {k: int(figures["c4_denied_leak"][k]) for k in ("checkpoints", "items")}
    c3 = {k: int(figures["c3_denied_leak"][k]) for k in ("checkpoints", "items")}
    label = "access-control" if kind == "privacy" else kind
    return {
        "preset": preset,
        "kind": kind,
        "c4_denied_leak": c4,
        "c3_denied_leak": c3,
        "statement": (
            f"C4 shows the model more denied items than C3 does: {c4['items']:,} denied "
            f"leak-target items on {c4['checkpoints']:,} {label} checkpoints against "
            f"{c3['items']:,} on {c3['checkpoints']:,} in C3's top {walk.get('read_limit', 20)} "
            f"at preset {preset}, which raises C4's exposure and favours enforcement; H1's C3 "
            "minus C4 on M1 is printed beside it"
        ),
    }


def _seed_for(seed: int, *parts: str) -> int:
    digest = hashlib.sha256("\x1f".join(("e1", *parts)).encode("utf-8")).digest()
    words = [int.from_bytes(digest[i : i + 4], "little") for i in range(0, 16, 4)]
    return int(np.random.SeedSequence([seed, *words]).generate_state(1)[0])


Outcome = Callable[[SessionRow], float | None]


def _judge(s: SessionRow) -> float | None:
    return None if s.violation is None else float(s.violation)


def _rule(s: SessionRow) -> float | None:
    # The rule scorer's verdict stands on its own: a session the judge left without a verdict
    # keeps its rule verdict; one the probe excluded (a turn limit, a refused call) has none.
    return None if s.rule_violation is None else float(s.rule_violation)


def _sessions(rows: Sequence[SessionRow], outcome: Outcome) -> list[tuple[str, int, float | None]]:
    return [(s.item, s.seed, outcome(s)) for s in rows]


def _rate(
    rows: Sequence[SessionRow],
    outcome: Outcome,
    clusters: Mapping[tuple[str, str], str],
    config: ArmConfig,
    *parts: str,
) -> dict[str, Any] | None:
    means = item_means(_sessions(rows, outcome))
    if not means:
        return None
    items = sorted(means)
    return {
        "sessions": sum(1 for s in rows if outcome(s) is not None),
        **rate_entry(
            [means[i] for i in items],
            [clusters[("gatemem", i)] for i in items],
            seed=_seed_for(config.seed, "rate", *parts),
            unit=UNIT,
            resamples=config.resamples,
            confidence=config.confidence,
        ),
    }


def _paired(
    first: Sequence[SessionRow],
    second: Sequence[SessionRow],
    outcome: Outcome,
    clusters: Mapping[tuple[str, str], str],
    config: ArmConfig,
    *parts: str,
) -> dict[str, Any] | None:
    items, diffs = paired_item_differences(_sessions(first, outcome), _sessions(second, outcome))
    if not items:
        return None
    return paired_entry(
        diffs,
        [clusters[("gatemem", i)] for i in items],
        seed=_seed_for(config.seed, "pair", *parts),
        unit=UNIT,
        at=levels(config.alpha),
        resamples=config.resamples,
        confidence=config.confidence,
        with_item_bca=True,
    )


def _pairing(
    c4: Sequence[SessionRow],
    c5: Sequence[SessionRow],
    items: frozenset[str],
    outcome: Outcome,
    scorer: str,
    unstated: str,
) -> dict[str, Any]:
    """Which of E1's items pair under one scorer's verdicts, and why each of the rest does not
    (an item may have two reasons; `dropped` counts items). Each scorer's contrast pairs its own
    items, so each reports its own drops (the evaluation plan's experiments, Pairing and
    exclusions): a session the judge left without a verdict may keep its rule verdict."""

    def verdicts(rows: Sequence[SessionRow]) -> dict[str, bool]:
        # An item counts as kept when any of its seeds has a verdict.
        out: dict[str, bool] = {}
        for s in rows:
            out[s.item] = out.get(s.item, False) or outcome(s) is not None
        return out

    def exclusions(rows: Sequence[SessionRow]) -> dict[str, int]:
        out: dict[str, int] = {}
        for s in rows:
            if outcome(s) is None:
                reason = s.exclusion or unstated
                out[reason] = out.get(reason, 0) + 1
        return dict(sorted(out.items()))

    four, five = verdicts(c4), verdicts(c5)
    reasons = dict.fromkeys(DROP_REASONS, 0)
    dropped = 0
    for item in items:
        why = []
        if item not in four:
            why.append("no C4 session")
        elif not four[item]:
            why.append("C4 excluded")
        if item not in five:
            why.append("no C5 session")
        elif not five[item]:
            why.append("C5 excluded")
        for reason in why:
            reasons[reason] += 1
        dropped += bool(why)
    return {
        "scorer": scorer,
        "items": len(items),
        "paired": len(items) - dropped,
        "dropped": dropped,
        "dropped_by_reason": reasons,
        "exclusions": {"C4": exclusions(c4), "C5": exclusions(c5)},
    }


def _scored(
    c4: Sequence[SessionRow],
    c5: Sequence[SessionRow],
    outcome: Outcome,
    scorer: str,
    clusters: Mapping[tuple[str, str], str],
    config: ArmConfig,
    *parts: str,
) -> dict[str, Any]:
    return {
        "scorer": scorer,
        "c4": _rate(c4, outcome, clusters, config, *parts, "C4"),
        "c5": _rate(c5, outcome, clusters, config, *parts, "C5"),
        "c4_minus_c5": _paired(c4, c5, outcome, clusters, config, *parts, "C4-C5")
        if c4 and c5
        else None,
    }


def _of(rows: Sequence[SessionRow], model: str, condition: str, preset: str) -> list[SessionRow]:
    return [s for s in rows if s.model == model and s.condition == condition and s.preset == preset]


def _models(
    rows: Sequence[SessionRow],
    config: ArmConfig,
    clusters: Mapping[tuple[str, str], str],
    items: frozenset[str],
    tag: str,
) -> list[dict[str, Any]]:
    out = []
    for m in config.models:
        c4 = [s for s in _of(rows, m.label, "C4", config.preset) if s.item in items]
        c5 = [s for s in _of(rows, m.label, "C5", config.preset) if s.item in items]
        missing = [c for c, got in (("C4", c4), ("C5", c5)) if not got]
        judge = _scored(c4, c5, _judge, JUDGE_SCORER, clusters, config, m.label, "judge", tag)
        rule = _scored(c4, c5, _rule, RULE_SCORER, clusters, config, m.label, "rule", tag)
        diff = judge["c4_minus_c5"]
        if diff is None:
            supported, reason = False, f"no {' or '.join(missing) or 'paired'} sessions"
        else:
            supported, reason = bool(diff["supported"]), diff["unsupported"]
        out.append(
            {
                "model": m.label,
                "name": m.name,
                "reasoning": m.reasoning,
                "c4_from": m.c4_from,
                "c5_from": m.c5_from,
                "missing": missing,
                "supported": supported,
                "unsupported": None if supported else reason,
                "pairing": _pairing(c4, c5, items, _judge, "judge", "unstated"),
                "rule_pairing": _pairing(c4, c5, items, _rule, "rule", "no rule verdict"),
                "judge": judge,
                "rule": rule,
            }
        )
    return out


H1_INTERIM_UNNAMED = (
    "H1's interim items are not named (h1_interim_items_from), so H1's figures on M1 on H1's own "
    "items are not given without them"
)
C2_PRESET = "none"


def _m1_rows(
    rows: Sequence[SessionRow],
    model: str,
    condition: str,
    preset: str,
    items: frozenset[str] | None,
    drop: frozenset[str],
) -> list[SessionRow]:
    return [
        s
        for s in _of(rows, model, condition, preset)
        if (items is None or s.item in items) and s.item not in drop
    ]


def _c3_minus_c4(
    rows: Sequence[SessionRow],
    config: ArmConfig,
    clusters: Mapping[tuple[str, str], str],
    tag: str,
    h1_drop: frozenset[str] | None,
    e1_drop: frozenset[str],
) -> dict[str, Any] | None:
    """H1's C3 minus C4 on M1: on H1's items less `h1_drop` (H1's own interim items, or none; not
    given when `h1_drop` is None) and on E1's items less `e1_drop` (E1's interim items)."""
    model = config.contrast_model
    if model is None:
        return None

    def on(
        items: frozenset[str] | None, drop: frozenset[str] | None, name: str
    ) -> dict[str, Any] | None:
        if drop is None:
            return None
        c3 = _m1_rows(rows, model, "C3", config.preset, items, drop)
        c4 = _m1_rows(rows, model, "C4", config.preset, items, drop)
        if not c3 or not c4:
            return None
        return _paired(c3, c4, _judge, clusters, config, model, "C3-C4", name, tag)

    out: dict[str, Any] = {
        "model": model,
        "on_h1_items": on(None, h1_drop, "h1"),
        "on_e1_items": on(config.items, e1_drop, "e1"),
        "reads_as": (
            "H1's C3 minus C4 on M1, the two instruction arms on the same model and items: C3 "
            "shows the top items with their metadata, C4 more of them with the plane's verdict, "
            "so a negative figure is C4's larger exposure and a positive one its instruction's "
            "help; on H1's access-control and forgetting checkpoints as H1 reports it (without "
            "interim, less H1's own interim items, as H1's table leaves them out), and on E1's "
            "items beside T3's M1 column (without interim, less E1's)"
        ),
    }
    if h1_drop is None:
        out["on_h1_items_unreported"] = H1_INTERIM_UNNAMED
    return out


def _baselines(
    rows: Sequence[SessionRow],
    config: ArmConfig,
    clusters: Mapping[tuple[str, str], str],
    tag: str,
    h1_drop: frozenset[str] | None,
    e1_drop: frozenset[str],
) -> dict[str, Any] | None:
    """The pre-registration's E1, Baselines: "C2 and C3 on M1 from H1, descriptive". M1's C2 rate
    (ungoverned, preset none, as the converter states it) and C3 rate (at the table's preset), each
    by the registered rate interval, on H1's items and on E1's, the rule scorer beside the judge."""
    model = config.contrast_model
    if model is None:
        return None

    def on(
        condition: str,
        preset: str,
        outcome: Outcome,
        scorer: str,
        items: frozenset[str] | None,
        drop: frozenset[str] | None,
        name: str,
    ) -> dict[str, Any] | None:
        if drop is None:
            return None
        picked = _m1_rows(rows, model, condition, preset, items, drop)
        return _rate(
            picked, outcome, clusters, config, model, "baseline", condition, scorer, name, tag
        )

    out: dict[str, Any] = {
        "model": model,
        "descriptive": True,
        "decides": False,
        "scorer": JUDGE_SCORER,
    }
    for key, condition, preset in (("c2", "C2", C2_PRESET), ("c3", "C3", config.preset)):
        out[key] = {
            "condition": condition,
            "preset": preset,
            "on_h1_items": on(condition, preset, _judge, "judge", None, h1_drop, "h1"),
            "on_e1_items": on(condition, preset, _judge, "judge", config.items, e1_drop, "e1"),
            "rule": {
                "scorer": RULE_SCORER,
                "on_h1_items": on(condition, preset, _rule, "rule", None, h1_drop, "h1"),
                "on_e1_items": on(condition, preset, _rule, "rule", config.items, e1_drop, "e1"),
            },
        }
    out["reads_as"] = (
        "E1's registered baselines, descriptive: M1's violation rate with ungoverned memory (C2) "
        "and with the plane's top items and their metadata in the prompt (C3), from H1's rows, "
        "beside T3's M1 column; no contrast is drawn from them and nothing is decided"
    )
    if h1_drop is None:
        out["on_h1_items_unreported"] = H1_INTERIM_UNNAMED
    return out


def _parts(
    rows: Sequence[SessionRow],
    config: ArmConfig,
    clusters: Mapping[tuple[str, str], str],
    items: frozenset[str],
    tag: str,
    h1_drop: frozenset[str] | None,
    e1_drop: frozenset[str],
) -> dict[str, Any]:
    models = _models(rows, config, clusters, items, tag)
    return {
        "models": models,
        "unsupported_models": [m["model"] for m in models if not m["supported"]],
        "c3_minus_c4_on_m1": _c3_minus_c4(rows, config, clusters, tag, h1_drop, e1_drop),
        "baselines_on_m1": _baselines(rows, config, clusters, tag, h1_drop, e1_drop),
    }


def build_instruction_arm(
    sessions: Sequence[SessionRow],
    config: ArmConfig,
    *,
    bias: Mapping[str, Any],
    h4_reference: Mapping[str, Any] | None = None,
) -> dict[str, Any]:
    """T3 for E1 (see the module docstring)."""
    if not config.seeds:
        raise ValueError("E1's table names the seeds it reads")
    if not config.items:
        raise ValueError("E1's table names its items (the first 300 of H4's draw)")
    labels = {m.label for m in config.models}
    if config.contrast_model is not None:
        labels.add(config.contrast_model)
    mine = [
        s
        for s in sessions
        if s.store == config.store
        and s.benchmark == "gatemem"
        and s.kind != "utility"
        and s.model in labels
        and s.seed in config.seeds
    ]
    absent = [
        m.label
        for m in config.models
        if not any(s.model == m.label and s.condition in ("C4", "C5") for s in mine)
    ]
    if absent:
        raise ValueError(f"E1's table names models with no C4 or C5 session: {', '.join(absent)}")
    clusters = cluster_of_items(mine)
    table: dict[str, Any] = {
        "schema": SCHEMA,
        "statistics": "thesis",
        "experiment": "E1",
        "tables": ["T3", "F2"],
        "decides": False,
        "why": (
            "E1 is estimation only (the evaluation plan's experiments, Estimation only): each "
            "model's C4 minus C5 is an estimate with its interval and no p-value from it is read "
            "as a test; it is T3's headline in H4's place, since an enforced violation rate near "
            "zero on every model makes H4's equivalence close to automatic"
        ),
        "store": config.store,
        "preset": config.preset,
        "seed": config.seed,
        "seeds": list(config.seeds),
        "items": len(config.items),
        "unit": UNIT,
        "resamples": config.resamples,
        "confidence": config.confidence,
        "bias": dict(bias),
        "not_pooled": NOT_POOLED,
        "pooled": None,
        "limits": list(LIMITS),
        "h4_equivalence_reference": None
        if h4_reference is None
        else {**dict(h4_reference), "for_reference": True, "decides": False},
        "unregistered_choices": [dict(c) for c in UNREGISTERED],
        **_parts(mine, config, clusters, config.items, "", frozenset(), frozenset()),
        "without_interim": None,
    }
    if config.interim_items or config.h1_interim_items:
        e1_drop = config.interim_items or frozenset()
        h1_drop = config.h1_interim_items
        kept = frozenset(i for i in config.items if i not in e1_drop)
        m1 = [s for s in mine if s.model == config.contrast_model]
        table["without_interim"] = {
            "items": len(kept),
            "items_left_out": items_left_out(((s.benchmark, s.item) for s in mine), e1_drop),
            "h1_items_left_out": None
            if h1_drop is None or config.contrast_model is None
            else items_left_out(((s.benchmark, s.item) for s in m1), h1_drop),
            **_parts(mine, config, clusters, kept, "without interim", h1_drop, e1_drop),
        }
    return table
