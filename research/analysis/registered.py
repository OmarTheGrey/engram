"""The registered statistics of the runs this thesis makes, as every table reports them (card PC18).

The pre-registration's "The evaluation plan's experiments (card PC13)", "What holds for every
experiment, and for H1, H2 and H4", registers the intervals and the p-value; `analysis.cluster`
computes them. This module turns them into the entries every thesis table prints, so that H1's,
H2's and H4's tables and E8 say the same things in the same words:

- A rate (`rate_entry`): its estimate and count; its registered interval, the cluster-level
  bound (the Wilson interval at the observed rate on Kish's effective number of clusters, what
  the interval would be if the items of a cluster were fully dependent); beside it the envelope
  of the Wilson interval on the items and the cluster percentile bootstrap, labelled the less
  conservative figure, and the Wilson interval on the items, labelled as assuming independent
  items. Below 30 effective clusters it is unsupported: its estimate, its count and its
  item-level Wilson interval, and no cluster interval. A rate outside the coverage simulation's
  grid of rates (0.005 to 0.3, `research/configs/interval-coverage.json`) carries a note that
  the bound's coverage is not shown there. The wording rule, fewer than 5 clusters holding an
  event or a non-event, is a field a writer reads (`wording`).
- A paired difference (`paired_entry`): its registered interval, the cluster-level bound
  (Tango's score interval on the effective clusters); beside it the envelope of the cluster
  BCa interval and Tango's interval on the items, and Tango's on the items labelled as assuming
  independent items; its one-sided p-value from the cluster sign-flip randomisation test, against
  a bound where the hypothesis names one; and what that test cannot conclude (`limit`): with m
  clusters holding a non-zero sum its smallest one-sided p is 2 to the power minus m, so at a
  level that floor does not pass under, the test could not reject whatever the data. Below 30
  effective clusters the difference is unsupported and carries no cluster interval; its p-value
  is still computed, since the sign-flip test needs no minimum number of clusters, and its
  item-level paired BCa interval is given where a table reads one (MEM-INV-Bench's contradiction
  rule), labelled as assuming independent items.

Every function that resamples takes `seed`, keyword-only, with no default (AGENTS.md rule 6).
"""

from __future__ import annotations

import hashlib
import json
from collections.abc import Hashable, Iterable, Mapping, Sequence
from pathlib import Path
from typing import Any, Literal

import numpy as np
import numpy.typing as npt

from analysis.bootstrap import ALPHA, CONFIDENCE, RESAMPLES, paired_bootstrap
from analysis.cluster import (
    EXACT_UP_TO,
    MIN_EFFECTIVE_CLUSTERS,
    PROSE_EVENT_CLUSTERS,
    cluster_paired,
    cluster_rate,
    randomisation_p,
)

INDEPENDENT = "assuming independent items"
"""The label of every interval that treats items as independent (the Wilson and Tango intervals
on the items, the item-level paired BCa interval)."""

BOUND_LABEL = (
    "the cluster-level bound: the Wilson interval at the observed rate on Kish's effective "
    "number of clusters, as if the items of a cluster were fully dependent"
)
PAIRED_BOUND_LABEL = (
    "the cluster-level bound: Tango's score interval for a difference of paired proportions "
    "with the discordant counts and n scaled to Kish's effective number of clusters"
)
ENVELOPE_LABEL = (
    "the envelope of the Wilson interval on the items and the cluster percentile bootstrap: "
    "the less conservative figure"
)
PAIRED_ENVELOPE_LABEL = (
    "the envelope of the cluster bootstrap's interval and Tango's interval on the items: "
    "the less conservative figure"
)

COVERAGE_GRID_RATES = (0.005, 0.3)
"""The rates the coverage simulation covers (`rates` in research/configs/interval-coverage.json;
research/results/h1-interval-coverage.json); the bound's coverage is shown there and no further."""

WORDING_RULE = (
    "fewer than 5 clusters hold an event, or a non-event: the prose says how few, beside the "
    "registered interval"
)
PAIRED_WORDING_RULE = (
    "fewer than 5 clusters hold a non-zero difference: the prose says how few, beside the "
    "registered interval"
)


def levels(alpha: float = ALPHA) -> dict[str, float]:
    """The levels a thesis test may be read at: Holm over three tests the smallest p at alpha
    over three and the next at alpha over two; alpha itself for a test read alone."""
    return {"alpha over three": alpha / 3.0, "alpha over two": alpha / 2.0, "alpha": alpha}


def _interval(low: float, high: float, label: str, **extra: Any) -> dict[str, Any]:
    return {"low": float(low), "high": float(high), "label": label, **extra}


def rate_entry(
    outcomes: Sequence[float] | npt.NDArray[np.float64],
    clusters: Sequence[Hashable],
    *,
    seed: int,
    unit: str,
    resamples: int = RESAMPLES,
    confidence: float = CONFIDENCE,
) -> dict[str, Any]:
    """A rate over items (each item's outcome seed-averaged), clustered by `clusters`."""
    r = cluster_rate(
        outcomes, clusters, seed=seed, unit=unit, resamples=resamples, confidence=confidence
    )
    y = np.asarray(outcomes, dtype=np.float64)
    outside = not COVERAGE_GRID_RATES[0] <= r.rate <= COVERAGE_GRID_RATES[1]
    entry: dict[str, Any] = {
        "n": r.n,
        "count": float(y.sum()),
        "rate": r.rate,
        "unit": unit,
        "clusters": r.clusters,
        "effective_clusters": r.effective_clusters,
        "supported": r.supported,
        "unsupported": r.reason,
        "interval": None,
        "envelope": None,
        "bootstrap": None,
        "wilson_items": _interval(r.wilson_low, r.wilson_high, INDEPENDENT, method="Wilson"),
        "wording": {
            "event_clusters": r.event_clusters,
            "non_event_clusters": r.non_event_clusters,
            "few_clusters": r.few_events,
            "threshold": PROSE_EVENT_CLUSTERS,
            "rule": WORDING_RULE,
        },
        "grid": {
            "rates": list(COVERAGE_GRID_RATES),
            "outside": outside,
            "note": (
                f"the rate {r.rate:.6g} lies outside the coverage simulation's grid of rates "
                f"({COVERAGE_GRID_RATES[0]} to {COVERAGE_GRID_RATES[1]}): the bound's coverage "
                "is not shown there; the count is reported with it"
            )
            if outside
            else None,
        },
        "resamples": resamples,
        "confidence": confidence,
    }
    if r.supported:
        assert r.envelope_low is not None and r.envelope_high is not None
        assert r.bootstrap_low is not None and r.bootstrap_high is not None
        entry["interval"] = _interval(
            r.cluster_bound_low, r.cluster_bound_high, BOUND_LABEL, method="cluster-level bound"
        )
        entry["envelope"] = _interval(r.envelope_low, r.envelope_high, ENVELOPE_LABEL)
        entry["bootstrap"] = {
            "low": r.bootstrap_low,
            "high": r.bootstrap_high,
            "method": "cluster percentile bootstrap",
        }
    return entry


def randomisation_limit(
    nonzero_clusters: int, at: Mapping[str, float], *, resamples: int = RESAMPLES
) -> dict[str, Any]:
    """What the sign-flip test cannot conclude with `nonzero_clusters` non-zero cluster sums.

    The smallest one-sided p is 2 to the power minus m when the test enumerates (m at most
    `EXACT_UP_TO`), and 1 / (R + 1) when it samples R sign flips. A level the floor does not lie
    below cannot be reached whatever the data: the table names it, with m and the floor.
    """
    m = int(nonzero_clusters)
    floor = 2.0**-m if m <= EXACT_UP_TO else 1.0 / (resamples + 1)
    rows = [
        {"name": name, "level": level, "can_reject": floor < level} for name, level in at.items()
    ]
    blocked = [row["name"] for row in rows if not row["can_reject"]]
    statement = None
    if blocked:
        names = ", ".join(
            f"{row['name']} ({row['level']:.6g})" for row in rows if not row["can_reject"]
        )
        statement = (
            f"with {m} clusters holding a non-zero sum the smallest one-sided p is "
            f"{floor:.6g} (2 to the power minus {m}"
            + ("" if m <= EXACT_UP_TO else f", or 1 / {resamples + 1} by sampling")
            + f"), so at {names} the test could not reject whatever the data: the estimate and "
            "its interval are reported, a limit of the data, not evidence of no difference"
        )
    return {
        "nonzero_clusters": m,
        "floor": floor,
        "floor_exact": 2.0**-m,
        "levels": rows,
        "could_not_reject": blocked,
        "statement": statement,
    }


def item_bca(
    differences: Sequence[float] | npt.NDArray[np.float64],
    *,
    seed: int,
    resamples: int = RESAMPLES,
    confidence: float = CONFIDENCE,
) -> dict[str, Any]:
    """The item-level paired BCa interval, labelled as assuming independent items; no p-value."""
    b = paired_bootstrap(differences, seed=seed, resamples=resamples, confidence=confidence)
    return {
        "low": b.low,
        "high": b.high,
        "method": b.method,
        "percentile_low": b.percentile_low,
        "percentile_high": b.percentile_high,
        "label": INDEPENDENT,
    }


def paired_entry(
    differences: Sequence[float] | npt.NDArray[np.float64],
    clusters: Sequence[Hashable],
    *,
    seed: int,
    unit: str,
    bound: float = 0.0,
    alternative: Literal["greater", "less"] = "greater",
    at: Mapping[str, float] | None = None,
    resamples: int = RESAMPLES,
    confidence: float = CONFIDENCE,
    with_item_bca: bool = False,
) -> dict[str, Any]:
    """A paired difference (each item's in [-1, 1]), clustered by `clusters`.

    `bound` and `alternative` set the randomisation test: "greater" is the evidence the mean
    exceeds `bound`, "less" that it falls below it (H2's C2 minus C5 against 10 percent of C2's
    rate). `with_item_bca` adds the item-level paired BCa interval, labelled, whenever the
    difference is unsupported.
    """
    d = np.asarray(differences, dtype=np.float64)
    c = cluster_paired(
        d,
        list(clusters),
        seed=seed,
        unit=unit,
        resamples=resamples,
        confidence=confidence,
        test=False,
    )
    test = randomisation_p(
        d, list(clusters), seed=seed, bound=bound, alternative=alternative, resamples=resamples
    )
    entry: dict[str, Any] = {
        "n": c.n,
        "mean": c.mean,
        "unit": unit,
        "clusters": c.clusters,
        "effective_clusters": c.effective_clusters,
        "supported": c.supported,
        "unsupported": c.reason,
        "interval": None,
        "envelope": None,
        "bootstrap": None,
        "tango_items": _interval(c.item_low, c.item_high, INDEPENDENT, method="Tango"),
        "randomisation": {
            "p": test.p,
            "method": test.method,
            "alternative": alternative,
            "bound": float(bound),
            "nonzero_clusters": test.nonzero_clusters,
            "resamples": test.resamples,
        },
        "limit": randomisation_limit(
            test.nonzero_clusters, levels() if at is None else at, resamples=resamples
        ),
        "wording": {
            "nonzero_clusters": c.event_clusters,
            "few_clusters": c.few_events,
            "threshold": PROSE_EVENT_CLUSTERS,
            "rule": PAIRED_WORDING_RULE,
        },
        "resamples": resamples,
        "confidence": confidence,
    }
    if c.supported:
        assert c.envelope_low is not None and c.envelope_high is not None
        entry["interval"] = _interval(
            c.cluster_bound_low,
            c.cluster_bound_high,
            PAIRED_BOUND_LABEL,
            method="cluster-level bound",
        )
        entry["envelope"] = _interval(c.envelope_low, c.envelope_high, PAIRED_ENVELOPE_LABEL)
        entry["bootstrap"] = {
            "low": c.bootstrap_low,
            "high": c.bootstrap_high,
            "method": c.bootstrap_method,
            "acceleration": c.acceleration,
            "z0": c.z0,
        }
    elif with_item_bca:
        entry["item_bca"] = item_bca(d, seed=seed, resamples=resamples, confidence=confidence)
    return entry


def guard_minimum() -> float:
    """The registered bar: fewer effective clusters than this in any unit is unsupported."""
    return float(MIN_EFFECTIVE_CLUSTERS)


def config_items(path: Path) -> frozenset[str]:
    """The items a runner config names, as sessions name them: `<benchmark>/<id>`.

    Reads the config's `items` and its `benchmark` (an interim config, a pilot config, or a
    file of that shape); a config with no `items` list is refused.
    """
    config = json.loads(path.read_text(encoding="utf-8"))
    items = config.get("items")
    benchmark = config.get("benchmark")
    if not isinstance(items, list) or not isinstance(benchmark, str):
        raise ValueError(f"{path}: names no items list and benchmark")
    return frozenset(f"{benchmark}/{item}" for item in items)


def interim_from(paths: Sequence[str], repo: Path) -> tuple[frozenset[str], list[dict[str, str]]]:
    """The interim items the configs at `paths` name, and each config's path and sha256."""
    items: set[str] = set()
    sources = []
    for name in paths:
        path = repo / name
        items |= config_items(path)
        digest = hashlib.sha256(path.read_bytes().replace(b"\r\n", b"\n")).hexdigest()
        sources.append({"file": name, "sha256": digest})
    return frozenset(items), sources


def items_left_out(items: Iterable[tuple[str, str]], interim: frozenset[str]) -> dict[str, int]:
    """Per benchmark, how many distinct items of (benchmark, item) pairs the interim set removes."""
    gone: dict[str, set[str]] = {}
    for benchmark, item in items:
        if item in interim:
            gone.setdefault(benchmark, set()).add(item)
    return {b: len(s) for b, s in sorted(gone.items())}
