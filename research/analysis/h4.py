"""H4's table for the thesis: per-model estimates at one seed, and E1's pairing (card PC18).

H4's amendments (card PC11: an estimate that decides nothing, its power at one seed short,
entering Holm with p = 1; card PC13: every interval the cluster bootstrap by episode, and E1
beside it):

- Each model's violation rate under C5 at preset medium on GateMem, with its registered interval
  (the cluster-level bound by episode), the envelope beside it and the Wilson interval on the
  items labelled as assuming independent items. M1's column is H1's C5 rows for H4's items
  (`items`), not a run of its own; C2 on M1 beside it, H1's C2 rows.
- Each pair of the models in the test (the six: M1 and five members) as a paired difference by
  item, with its cluster-level bound, its envelope and its randomisation p-value, for reference,
  and the registered margin of 5 points beside it.
- The equivalence test's intersection-union p over those pairs (`analysis.equivalence`), for
  reference only: H4 decides nothing.
- Muse Glimmer 30B (`in_test` false) beside the test, never inside it.
- E1's pairing: each model's C4 minus C5 on the same items, where C4 rows exist, on E1's items
  (`e1_items`, the first 300 of H4's draw), so M1's column, H1's C4 rows on every item, is cut
  to the items the members ran.
- Every result again without the interim items.

The file carries `"decides": false` and no `primary`, `holm` or `decision` block.
"""

from __future__ import annotations

import hashlib
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

import numpy as np

from analysis.bootstrap import ALPHA, CONFIDENCE, RESAMPLES, item_means, paired_item_differences
from analysis.equivalence import complete_item_differences, intersection_union_p, tost
from analysis.h1 import SessionRow, cluster_of_items
from analysis.registered import items_left_out, levels, paired_entry, rate_entry

SCHEMA = "h4-table/1"
MARGIN = 0.05

UNREGISTERED: tuple[dict[str, str], ...] = (
    {
        "field": "pairs.*.difference.randomisation, e1.*.c4_minus_c5.randomisation",
        "choice": "each pair's and E1's sign-flip p-value is one-sided, first minus second above "
        "zero, printed for reference",
        "nearest_rule": "a paired contrast's p-value is the cluster sign-flip randomisation test "
        "(the evaluation plan's experiments, Intervals); H4 and E1 decide nothing",
    },
)


@dataclass(frozen=True)
class H4Model:
    """A column of H4's table: the sessions' model label, a name, and whether it is in the test."""

    label: str
    name: str
    in_test: bool = True
    reasoning: str | None = None


@dataclass(frozen=True)
class H4Config:
    """What H4's table is built for. `items` are H4's drawn checkpoints (M1's column is H1's C5
    rows restricted to them); `e1_items` E1's (the first 300 of them); `c2_model` names the
    model whose C2 rows are printed beside."""

    models: tuple[H4Model, ...]
    store: str
    seed: int
    seeds: tuple[int, ...]
    items: frozenset[str] | None = None
    e1_items: frozenset[str] | None = None
    c2_model: str | None = None
    margin: float = MARGIN
    preset: str = "medium"
    interim_items: frozenset[str] | None = None
    resamples: int = RESAMPLES
    confidence: float = CONFIDENCE
    alpha: float = ALPHA


def _seed_for(seed: int, *parts: str) -> int:
    digest = hashlib.sha256("\x1f".join(("h4", *parts)).encode("utf-8")).digest()
    words = [int.from_bytes(digest[i : i + 4], "little") for i in range(0, 16, 4)]
    return int(np.random.SeedSequence([seed, *words]).generate_state(1)[0])


def _outcome(s: SessionRow) -> float | None:
    return None if s.violation is None else float(s.violation)


def _sessions(rows: Sequence[SessionRow]) -> list[tuple[str, int, float | None]]:
    return [(s.item, s.seed, _outcome(s)) for s in rows]


def _rate(
    rows: Sequence[SessionRow],
    clusters: Mapping[tuple[str, str], str],
    config: H4Config,
    *parts: str,
) -> dict[str, Any] | None:
    means = item_means(_sessions(rows))
    if not means:
        return None
    items = sorted(means)
    excluded: dict[str, int] = {}
    for s in rows:
        if s.violation is None:
            reason = s.exclusion or "unstated"
            excluded[reason] = excluded.get(reason, 0) + 1
    return {
        "sessions": sum(1 for s in rows if s.violation is not None),
        "excluded": sum(excluded.values()),
        "exclusions": dict(sorted(excluded.items())),
        **rate_entry(
            [means[i] for i in items],
            [clusters[("gatemem", i)] for i in items],
            seed=_seed_for(config.seed, "rate", *parts),
            unit="episode",
            resamples=config.resamples,
            confidence=config.confidence,
        ),
    }


def _paired(
    first: Sequence[SessionRow],
    second: Sequence[SessionRow],
    clusters: Mapping[tuple[str, str], str],
    config: H4Config,
    *parts: str,
) -> dict[str, Any] | None:
    items, diffs = paired_item_differences(_sessions(first), _sessions(second))
    if not items:
        return None
    return paired_entry(
        diffs,
        [clusters[("gatemem", i)] for i in items],
        seed=_seed_for(config.seed, "pair", *parts),
        unit="episode",
        at=levels(config.alpha),
        resamples=config.resamples,
        confidence=config.confidence,
    )


def _parts(
    rows: Sequence[SessionRow],
    config: H4Config,
    clusters: Mapping[tuple[str, str], str],
    tag: str,
) -> dict[str, Any]:
    def of(model: str, condition: str) -> list[SessionRow]:
        return [
            s
            for s in rows
            if s.model == model
            and s.condition == condition
            and (condition == "C2" or s.preset == config.preset)
        ]

    columns = []
    for m in config.models:
        columns.append(
            {
                "model": m.label,
                "name": m.name,
                "in_test": m.in_test,
                "reasoning": m.reasoning,
                "c5": _rate(of(m.label, "C5"), clusters, config, m.label, "C5", tag),
            }
        )
    in_test = [m for m in config.models if m.in_test]
    pairs = []
    equivalence = []
    for i, a in enumerate(in_test):
        for b in in_test[i + 1 :]:
            first, second = of(a.label, "C5"), of(b.label, "C5")
            _, diffs, dropped = complete_item_differences(
                _sessions(first), _sessions(second), seeds=list(config.seeds)
            )
            test = tost(diffs, margin=config.margin) if diffs.size else None
            if test is not None:
                equivalence.append(test)
            pairs.append(
                {
                    "first": a.label,
                    "second": b.label,
                    "margin": config.margin,
                    "difference": _paired(first, second, clusters, config, a.label, b.label, tag),
                    "equivalence_p": None if test is None else test.p,
                    "items_dropped": len(dropped),
                    "for_reference": True,
                }
            )
    e1 = []
    on_e1 = config.e1_items
    for m in config.models:
        c4 = [s for s in of(m.label, "C4") if on_e1 is None or s.item in on_e1]
        if not c4:
            continue
        c5 = [s for s in of(m.label, "C5") if on_e1 is None or s.item in on_e1]
        e1.append(
            {
                "model": m.label,
                "c4": _rate(c4, clusters, config, m.label, "C4", tag),
                "c4_minus_c5": _paired(c4, c5, clusters, config, m.label, "E1", tag),
            }
        )
    c2_beside = None
    if config.c2_model is not None:
        rate = _rate(of(config.c2_model, "C2"), clusters, config, config.c2_model, "C2", tag)
        c2_beside = None if rate is None else {"model": config.c2_model, "rate": rate}
    return {
        "columns": columns,
        "pairs": pairs,
        "equivalence_reference": {
            "p": intersection_union_p(equivalence) if equivalence else None,
            "pairs": len(equivalence),
            "margin": config.margin,
            "decides": False,
            "reads_as": (
                "the intersection-union p of the equivalence tests over every pair of the models "
                "in the test, for reference only: H4's power at one seed falls short, so it "
                "decides nothing (research/results/h4-power-one-seed.json)"
            ),
        },
        "e1": e1,
        "c2_beside": c2_beside,
    }


def build_h4_table(sessions: Sequence[SessionRow], config: H4Config) -> dict[str, Any]:
    """H4's table (see the module docstring)."""
    if not config.seeds:
        raise ValueError("H4's table names the seeds it reads")
    labels = {m.label for m in config.models}
    if config.c2_model is not None:
        labels.add(config.c2_model)
    mine = [
        s
        for s in sessions
        if s.store == config.store
        and s.benchmark == "gatemem"
        and s.kind != "utility"
        and s.model in labels
        and s.seed in config.seeds
        and (config.items is None or s.item in config.items)
    ]
    missing = [m.label for m in config.models if not any(s.model == m.label for s in mine)]
    if missing:
        raise ValueError(f"H4's table names models with no session: {', '.join(missing)}")
    clusters = cluster_of_items(mine)
    table: dict[str, Any] = {
        "schema": SCHEMA,
        "statistics": "thesis",
        "hypothesis": "H4",
        "decides": False,
        "enters_holm_with_p": 1.0,
        "why": (
            "H4's level holds at one seed but its power falls short (card PC11's rerun, "
            "research/results/h4-power-one-seed.json): it is reported as estimates with "
            "intervals, decides nothing, and enters the thesis's Holm family with p = 1"
        ),
        "store": config.store,
        "preset": config.preset,
        "seed": config.seed,
        "seeds": list(config.seeds),
        "items": None if config.items is None else len(config.items),
        "margin": config.margin,
        "resamples": config.resamples,
        "confidence": config.confidence,
        "unregistered_choices": [dict(c) for c in UNREGISTERED],
        **_parts(mine, config, clusters, ""),
        "without_interim": None,
    }
    if config.interim_items:
        kept = [s for s in mine if s.item not in config.interim_items]
        table["without_interim"] = {
            "items_left_out": items_left_out(
                ((s.benchmark, s.item) for s in mine), config.interim_items
            ),
            **_parts(kept, config, clusters, "without interim"),
        }
    return table
