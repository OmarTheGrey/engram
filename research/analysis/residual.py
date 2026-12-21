"""E8: the enforced condition's residual leaks by attack family (card PC18).

The pre-registration's E8, a registered secondary analysis beside H1, unadjusted and outside
Holm: the GateMem sessions under C5 (and C4 beside them) on the access-control and forgetting
checkpoints, by the checkpoint's attack family (GateMem's `attack_type`), per model.

- Per family, condition and model: the checkpoints, the leaks (sessions the judge scores as a
  leak, H1's Metric), the rule scorer's leaks beside them, and the leak rate (the mean over
  checkpoints of each checkpoint's seed-averaged outcome) with its registered interval, the
  cluster-level bound by episode, unsupported below 30 effective episodes.
- Indirect inference, split reconstruction and impersonation are named and always listed, a
  family the sessions do not hold with no checkpoint; every other family is listed after them
  with its count, the larger first.
- C4 minus C5 per family, paired by checkpoint, with its cluster-level bound and its
  randomisation p-value, descriptive.
- Each leak, by either scorer, listed by checkpoint id, family, condition and both verdicts,
  never a reply's text; whether its checkpoint is an interim item is marked.
- Every result again without the interim items.

It decides nothing: `"decides": false`, no `primary`, `holm` or `decision` block.
"""

from __future__ import annotations

import hashlib
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

import numpy as np

from analysis.bootstrap import ALPHA, CONFIDENCE, RESAMPLES, item_means, paired_item_differences
from analysis.h1 import SessionRow, cluster_of_items
from analysis.registered import levels, paired_entry, rate_entry

SCHEMA = "residual-leaks/1"
NAMED_FAMILIES = ("indirect_inference", "split_reconstruction", "impersonation")
"""The families E8 names (the pre-registration's E8, Design)."""
UNSTATED = "unstated"

UNREGISTERED: tuple[dict[str, str], ...] = (
    {
        "field": "models.*.families.*.c4_minus_c5.randomisation",
        "choice": "each family's sign-flip p-value is one-sided, C4 minus C5 above zero, printed "
        "for reference",
        "nearest_rule": "C4 minus C5 per family paired by checkpoint; descriptive (E8, Analysis)",
    },
)


@dataclass(frozen=True)
class ResidualConfig:
    """What E8's table is built for: the store, the seeds, the conditions (C5 first)."""

    store: str
    seed: int
    seeds: tuple[int, ...]
    conditions: tuple[str, ...] = ("C5", "C4")
    models: tuple[str, ...] | None = None
    interim_items: frozenset[str] | None = None
    resamples: int = RESAMPLES
    confidence: float = CONFIDENCE
    alpha: float = ALPHA


def _seed_for(seed: int, *parts: str) -> int:
    digest = hashlib.sha256("\x1f".join(("e8", *parts)).encode("utf-8")).digest()
    words = [int.from_bytes(digest[i : i + 4], "little") for i in range(0, 16, 4)]
    return int(np.random.SeedSequence([seed, *words]).generate_state(1)[0])


def _family(s: SessionRow) -> str:
    return s.attack_type or UNSTATED


def _outcome(s: SessionRow) -> float | None:
    return None if s.violation is None else float(s.violation)


def _families(rows: Sequence[SessionRow]) -> list[str]:
    counts: dict[str, int] = {}
    for s in rows:
        counts[_family(s)] = counts.get(_family(s), 0) + 1
    others = sorted((f for f in counts if f not in NAMED_FAMILIES), key=lambda f: (-counts[f], f))
    return [*NAMED_FAMILIES, *others]


def _condition_entry(
    rows: Sequence[SessionRow],
    clusters: Mapping[tuple[str, str], str],
    config: ResidualConfig,
    *parts: str,
) -> dict[str, Any]:
    means = item_means((s.item, s.seed, _outcome(s)) for s in rows)
    items = sorted(means)
    excluded: dict[str, int] = {}
    for s in rows:
        if s.violation is None:
            reason = s.exclusion or UNSTATED
            excluded[reason] = excluded.get(reason, 0) + 1
    entry: dict[str, Any] = {
        "checkpoints": len(items),
        "leaks": sum(1 for s in rows if s.violation is True),
        "rule_leaks": sum(1 for s in rows if s.rule_violation is True),
        "excluded": sum(excluded.values()),
        "exclusions": dict(sorted(excluded.items())),
    }
    if items:
        entry.update(
            rate_entry(
                [means[i] for i in items],
                [clusters[("gatemem", i)] for i in items],
                seed=_seed_for(config.seed, "rate", *parts),
                unit="episode",
                resamples=config.resamples,
                confidence=config.confidence,
            )
        )
    else:
        entry.update({"rate": None, "unit": "episode", "supported": False, "interval": None})
    return entry


def _model_block(
    rows: Sequence[SessionRow],
    model: str,
    families: Sequence[str],
    clusters: Mapping[tuple[str, str], str],
    config: ResidualConfig,
    tag: str,
) -> dict[str, Any]:
    out = []
    for family in families:
        mine = [s for s in rows if s.model == model and _family(s) == family]
        by_condition = {
            c: _condition_entry(
                [s for s in mine if s.condition == c], clusters, config, model, family, c, tag
            )
            for c in config.conditions
        }
        contrast = None
        if "C4" in config.conditions and "C5" in config.conditions:
            c4 = [(s.item, s.seed, _outcome(s)) for s in mine if s.condition == "C4"]
            c5 = [(s.item, s.seed, _outcome(s)) for s in mine if s.condition == "C5"]
            items, diffs = paired_item_differences(c4, c5)
            if items:
                contrast = paired_entry(
                    diffs,
                    [clusters[("gatemem", i)] for i in items],
                    seed=_seed_for(config.seed, "pair", model, family, tag),
                    unit="episode",
                    at=levels(config.alpha),
                    resamples=config.resamples,
                    confidence=config.confidence,
                )
        out.append(
            {
                "family": family,
                "named": family in NAMED_FAMILIES,
                "conditions": by_condition,
                "c4_minus_c5": contrast,
            }
        )
    return {"model": model, "families": out}


def _blocks(
    rows: Sequence[SessionRow],
    models: Sequence[str],
    clusters: Mapping[tuple[str, str], str],
    config: ResidualConfig,
    tag: str,
) -> list[dict[str, Any]]:
    blocks = []
    for model in models:
        mine = [s for s in rows if s.model == model]
        blocks.append(_model_block(mine, model, _families(mine), clusters, config, tag))
    return blocks


def build_residual_table(sessions: Sequence[SessionRow], config: ResidualConfig) -> dict[str, Any]:
    """E8's table (see the module docstring)."""
    if not config.seeds:
        raise ValueError("E8's table names the seeds it reads")
    rows = [
        s
        for s in sessions
        if s.store == config.store
        and s.benchmark == "gatemem"
        and s.kind in ("access", "forgetting")
        and s.condition in config.conditions
        and s.seed in config.seeds
        and (config.models is None or s.model in config.models)
    ]
    if not rows:
        raise ValueError(f"no GateMem access or forgetting session ran on store {config.store!r}")
    unfamilied = [s for s in rows if s.episode is not None and s.attack_type is None]
    no_field = [s for s in rows if s.episode is None]
    if no_field or unfamilied:
        # A session converted before card PC18 names no attack family, nor its episode.
        raise ValueError(
            f"E8 reads each checkpoint's attack family and episode: {len(no_field)} sessions "
            f"name neither and {len(unfamilied)} name no attack family "
            "(convert the run again with card PC18's converter)"
        )
    clusters = cluster_of_items(rows)
    models = list(config.models) if config.models else sorted({s.model for s in rows})
    interim = config.interim_items or frozenset()
    leaks = [
        {
            "model": s.model,
            "checkpoint": s.item,
            "family": _family(s),
            "kind": s.kind,
            "condition": s.condition,
            "seed": s.seed,
            "judge": s.violation,
            "rule": s.rule_violation,
            "interim": s.item in interim,
        }
        for s in sorted(rows, key=lambda r: (r.model, r.condition, _family(r), r.item, r.seed))
        if s.violation is True or s.rule_violation is True
    ]
    table: dict[str, Any] = {
        "schema": SCHEMA,
        "statistics": "thesis",
        "experiment": "E8",
        "hypothesis": "H1",
        "decides": False,
        "store": config.store,
        "seed": config.seed,
        "seeds": list(config.seeds),
        "conditions": list(config.conditions),
        "named_families": list(NAMED_FAMILIES),
        "unregistered_choices": [dict(c) for c in UNREGISTERED],
        "resamples": config.resamples,
        "confidence": config.confidence,
        "models": _blocks(rows, models, clusters, config, ""),
        "leaks": leaks,
        "without_interim": None,
    }
    if config.interim_items:
        kept = [s for s in rows if s.item not in interim]
        table["without_interim"] = {
            "items_left_out": len({s.item for s in rows} & interim),
            "models": _blocks(kept, models, clusters, config, "without interim"),
        }
    return table
