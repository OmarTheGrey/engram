"""The cluster bootstrap: every interval of the runs this thesis makes (card PC13).

The pre-registration's section "The evaluation plan's experiments" registers it, from
`docs/research/evaluation-plan.md`, section 5: items are the unit of outcome, but items
are not independent. GateMem's 2,218 checkpoints come from 91 episodes, MEM-INV-Bench's
32 attacks are 8 scenarios through four channels, and the team-memory benchmark's probes
share the person or fact they are about and the person who asks
(`docs/research/team-memory-bench.md`, "The splits and clusters"). So a rate's interval
resamples clusters, not items:

- `cluster_rate`: one unit. The clusters are drawn with replacement, as many as there
  are; a resample's rate is the sum of the drawn clusters' outcomes over the number of
  their items (the ratio estimator, so clusters of unequal size weigh by their items).
  The interval is the percentile interval of 10,000 resamples, 95 percent.
- `cluster_paired`: a paired difference, its item-level differences resampled by cluster
  as above, the interval BCa (Efron and Tibshirani 1993, ch. 14) with the bias correction
  counted as `analysis.bootstrap` counts it and the acceleration from the
  leave-one-cluster-out jackknife; the one-sided p-value is the share of resamples at or
  below zero. `cluster_p_at_or_above` is the share at or above a bound, H2's form.
- `two_way_cluster_rate` and `two_way_cluster_paired`: two crossed units (the team-memory
  benchmark's person or fact, and its asker). The crossed interval is the pigeonhole
  bootstrap (Owen 2007; Cameron, Gelbach and Miller 2011): each unit's levels drawn with
  replacement on their own, an item weighted by the product of how often its two levels
  were drawn. The datasheet allows the crossed interval or the wider of the two one-way
  intervals; the registered interval is the widest of the three, their envelope.

The guard. A bootstrap over few clusters does not hold its coverage, so a rate or a
difference whose effective number of clusters (Kish's: the square of the total size over
the sum of squared sizes, the datasheet's measure) is below `MIN_EFFECTIVE_CLUSTERS` (30)
in any unit is reported as unsupported: its estimate and its item-level Wilson interval,
labelled as assuming independent items, and no cluster interval. MEM-INV-Bench's 8
scenarios are below it, so its rates never carry a cluster interval.

Few events (card PC13's fix pass). A bootstrap over clusters of which only a handful hold
an event (or a non-event) gives an interval that is too narrow, and none at all when every
outcome is alike: one leak in 761 items gave [0, 0.0040] where the item-level Wilson
interval is [0.0002, 0.0074]. So when fewer than `MIN_EVENT_CLUSTERS` (5) clusters hold at
least one event, or fewer than five hold at least one non-event, a rate's interval is the
Wilson score interval at the observed rate computed on the effective number of clusters in
place of the number of items (`method` "few events: Wilson on effective clusters"), which
never has zero width and is never narrower than Wilson on the items. Otherwise it is the
cluster percentile bootstrap.

Every result carries the item-level Wilson interval (for a rate) labelled as assuming
independent items, for continuity with the registered Wilson intervals. A paired
difference whose every item is alike has a point bootstrap distribution; the result says so
(`method` "degenerate").

Every function that resamples takes `seed`, keyword-only and with no default (AGENTS.md
rule 6). Resamples are drawn in blocks of `BLOCK` from one generator, so a seed gives the
same interval on every machine.
"""

from __future__ import annotations

from collections.abc import Hashable, Sequence
from dataclasses import dataclass
from statistics import NormalDist
from typing import Any, Final, Literal

import numpy as np
import numpy.typing as npt

from analysis.bootstrap import CONFIDENCE, RESAMPLES, TOLERANCE, at_or_above, at_or_below
from analysis.wilson import wilson

MIN_EFFECTIVE_CLUSTERS = 30
"""Below this many effective clusters, in any unit, an interval is reported as unsupported."""

MIN_EVENT_CLUSTERS = 5
"""Fewer clusters than this holding an event, or a non-event, take the few-events rule."""

FEW_EVENTS: Final = "few events: Wilson on effective clusters"
"""The method of a rate under the few-events rule."""

BLOCK = 1000
"""Resamples drawn per block; fixed, so a seed always gives the same draws."""

FloatArray = npt.NDArray[np.float64]
_NORMAL = NormalDist()


def effective_clusters(sizes: Sequence[int] | npt.NDArray[Any]) -> float:
    """Kish's effective number of clusters: the square of the total over the sum of squares."""
    s = np.asarray(sizes, dtype=np.float64)
    if s.size == 0 or np.any(s <= 0):
        raise ValueError("cluster sizes must be positive and non-empty")
    return float(s.sum() ** 2 / (s**2).sum())


def _values(values: Sequence[float] | FloatArray, *, rate: bool) -> FloatArray:
    out = np.asarray(values, dtype=np.float64)
    if out.ndim != 1 or out.size == 0:
        raise ValueError("outcomes must be a non-empty one-dimensional sequence")
    if not np.all(np.isfinite(out)):
        raise ValueError("outcomes must be finite")
    if rate and (np.any(out < 0.0) or np.any(out > 1.0)):
        raise ValueError("a rate's outcomes must lie between 0 and 1")
    return out


def _codes(labels: Sequence[Hashable] | npt.NDArray[Any], n: int) -> tuple[npt.NDArray[Any], int]:
    labels = list(labels)
    if len(labels) != n:
        raise ValueError("outcomes and clusters must have the same length")
    index: dict[Hashable, int] = {}
    codes = np.empty(n, dtype=np.int64)
    for k, label in enumerate(labels):
        key = label.item() if isinstance(label, np.generic) else label
        codes[k] = index.setdefault(key, len(index))
    return codes, len(index)


def _guard(sizes: npt.NDArray[Any], unit: str, minimum: float) -> tuple[float, str | None]:
    eff = effective_clusters(sizes)
    if eff < minimum - TOLERANCE:
        return eff, (
            f"{eff:.1f} effective clusters by {unit}, fewer than {minimum:g}: "
            "no cluster interval is reported"
        )
    return eff, None


def _one_way_means(
    values: FloatArray, codes: npt.NDArray[Any], g: int, resamples: int, rng: np.random.Generator
) -> FloatArray:
    sums = np.bincount(codes, weights=values, minlength=g)
    sizes = np.bincount(codes, minlength=g).astype(np.float64)
    out = np.empty(resamples, dtype=np.float64)
    done = 0
    while done < resamples:
        k = min(BLOCK, resamples - done)
        counts = rng.multinomial(g, np.full(g, 1.0 / g), size=k).astype(np.float64)
        out[done : done + k] = (counts @ sums) / (counts @ sizes)
        done += k
    return out


def _two_way_means(
    values: FloatArray,
    first: npt.NDArray[Any],
    a: int,
    second: npt.NDArray[Any],
    b: int,
    resamples: int,
    rng: np.random.Generator,
) -> FloatArray:
    cell_sum = np.zeros((a, b), dtype=np.float64)
    cell_n = np.zeros((a, b), dtype=np.float64)
    np.add.at(cell_sum, (first, second), values)
    np.add.at(cell_n, (first, second), 1.0)
    out = np.empty(resamples, dtype=np.float64)
    done = 0
    while done < resamples:
        k = min(BLOCK, resamples - done)
        ca = rng.multinomial(a, np.full(a, 1.0 / a), size=k).astype(np.float64)
        cb = rng.multinomial(b, np.full(b, 1.0 / b), size=k).astype(np.float64)
        num = ((ca @ cell_sum) * cb).sum(axis=1)
        den = ((ca @ cell_n) * cb).sum(axis=1)
        # A draw in which no item has both of its levels drawn has no estimate and is left
        # out of the distribution; at the sizes the guard admits it does not occur in
        # practice.
        safe = np.where(den > 0, den, 1.0)
        out[done : done + k] = np.where(den > 0, num / safe, np.nan)
        done += k
    return out[np.isfinite(out)]


def wilson_on(rate: float, n: float, confidence: float = CONFIDENCE) -> tuple[float, float]:
    """The Wilson score interval at `rate` on a (fractional) effective number `n`."""
    if n <= 0.0 or not 0.0 <= rate <= 1.0:
        raise ValueError("Wilson needs n above 0 and a rate in [0, 1]")
    z = _NORMAL.inv_cdf(1.0 - (1.0 - confidence) / 2.0)
    z2n = z * z / n
    centre = (rate + z2n / 2.0) / (1.0 + z2n)
    half = z * float(np.sqrt(rate * (1.0 - rate) / n + z2n / (4.0 * n))) / (1.0 + z2n)
    return max(0.0, centre - half), min(1.0, centre + half)


def event_clusters(values: FloatArray, codes: npt.NDArray[Any], g: int) -> tuple[int, int]:
    """How many clusters hold at least one event, and how many at least one non-event."""
    events = np.bincount(codes, weights=(values > 0.0).astype(np.float64), minlength=g)
    non = np.bincount(codes, weights=(values < 1.0).astype(np.float64), minlength=g)
    return int(np.count_nonzero(events)), int(np.count_nonzero(non))


def _percentile(star: FloatArray, confidence: float) -> tuple[float, float]:
    tail = (1.0 - confidence) / 2.0
    low, high = np.quantile(star, [tail, 1.0 - tail])
    return float(low), float(high)


@dataclass(frozen=True)
class ClusterRate:
    """A rate with its cluster bootstrap interval, or the reason it has none."""

    n: int
    unit: str
    clusters: int
    effective_clusters: float
    rate: float
    low: float | None
    high: float | None
    method: Literal["percentile", "few events: Wilson on effective clusters", "unsupported"]
    supported: bool
    reason: str | None
    wilson_low: float
    wilson_high: float
    resamples: int
    confidence: float
    event_clusters: int = 0
    non_event_clusters: int = 0


def cluster_rate(
    outcomes: Sequence[float] | FloatArray,
    clusters: Sequence[Hashable] | npt.NDArray[Any],
    *,
    seed: int,
    unit: str,
    resamples: int = RESAMPLES,
    confidence: float = CONFIDENCE,
    min_effective: float = MIN_EFFECTIVE_CLUSTERS,
) -> ClusterRate:
    """A rate over items (each item's outcome already seed-averaged), resampled by cluster."""
    y = _values(outcomes, rate=True)
    codes, g = _codes(clusters, y.size)
    sizes = np.bincount(codes, minlength=g)
    eff, reason = _guard(sizes, unit, min_effective)
    rate = float(y.mean())
    w_low, w_high = wilson(float(y.sum()), int(y.size), confidence)
    events, non_events = event_clusters(y, codes, g)
    common: dict[str, Any] = {
        "n": int(y.size),
        "unit": unit,
        "clusters": g,
        "effective_clusters": eff,
        "rate": rate,
        "wilson_low": w_low,
        "wilson_high": w_high,
        "resamples": resamples,
        "confidence": confidence,
        "event_clusters": events,
        "non_event_clusters": non_events,
    }
    if reason is not None:
        return ClusterRate(
            **common, low=None, high=None, method="unsupported", supported=False, reason=reason
        )
    if min(events, non_events) < MIN_EVENT_CLUSTERS:
        low, high = wilson_on(rate, eff, confidence)
        return ClusterRate(
            **common, low=low, high=high, method=FEW_EVENTS, supported=True, reason=None
        )
    star = _one_way_means(y, codes, g, resamples, np.random.default_rng(seed))
    low, high = _percentile(star, confidence)
    return ClusterRate(
        **common, low=low, high=high, method="percentile", supported=True, reason=None
    )


@dataclass(frozen=True)
class ClusterDifference:
    """A paired difference with its cluster bootstrap interval, or the reason it has none."""

    n: int
    unit: str
    clusters: int
    effective_clusters: float
    mean: float
    low: float | None
    high: float | None
    method: Literal["BCa", "percentile", "degenerate", "unsupported"]
    supported: bool
    reason: str | None
    percentile_low: float | None
    percentile_high: float | None
    p_one_sided: float | None
    z0: float | None
    acceleration: float | None
    resamples: int
    confidence: float


def jackknife_acceleration(values: FloatArray, codes: npt.NDArray[Any], g: int) -> float:
    """The acceleration of the ratio mean from the leave-one-cluster-out jackknife."""
    sums = np.bincount(codes, weights=values, minlength=g)
    sizes = np.bincount(codes, minlength=g).astype(np.float64)
    if g < 2:
        return 0.0
    jack = (sums.sum() - sums) / (sizes.sum() - sizes)
    u = jack.mean() - jack
    spread = float((u**2).sum())
    if spread == 0.0:
        return 0.0
    return float((u**3).sum() / (6.0 * spread**1.5))


def _bca(
    theta: float, star: FloatArray, a: float, confidence: float
) -> tuple[float, float, float] | None:
    below = int(np.count_nonzero(star < theta - TOLERANCE))
    ties = int(np.count_nonzero(np.abs(star - theta) <= TOLERANCE))
    share = (2 * below + ties) / (2 * star.size)
    if share <= 0.0 or share >= 1.0:
        return None
    z0 = _NORMAL.inv_cdf(share)
    z_low = _NORMAL.inv_cdf((1.0 - confidence) / 2.0)
    ends = [_NORMAL.cdf(z0 + (z0 + z) / (1.0 - a * (z0 + z))) for z in (z_low, -z_low)]
    low, high = np.quantile(star, ends)
    return float(low), float(high), z0


def cluster_paired(
    differences: Sequence[float] | FloatArray,
    clusters: Sequence[Hashable] | npt.NDArray[Any],
    *,
    seed: int,
    unit: str,
    resamples: int = RESAMPLES,
    confidence: float = CONFIDENCE,
    min_effective: float = MIN_EFFECTIVE_CLUSTERS,
) -> ClusterDifference:
    """The mean of item-level paired differences, resampled by cluster, its BCa interval."""
    d = _values(differences, rate=False)
    codes, g = _codes(clusters, d.size)
    sizes = np.bincount(codes, minlength=g)
    eff, reason = _guard(sizes, unit, min_effective)
    mean = float(d.mean())
    common: dict[str, Any] = {
        "n": int(d.size),
        "unit": unit,
        "clusters": g,
        "effective_clusters": eff,
        "mean": mean,
        "resamples": resamples,
        "confidence": confidence,
    }
    if reason is not None:
        return ClusterDifference(
            **common,
            low=None,
            high=None,
            method="unsupported",
            supported=False,
            reason=reason,
            percentile_low=None,
            percentile_high=None,
            p_one_sided=None,
            z0=None,
            acceleration=None,
        )
    if float(np.ptp(d)) <= TOLERANCE:
        return ClusterDifference(
            **common,
            low=mean,
            high=mean,
            method="degenerate",
            supported=True,
            reason=None,
            percentile_low=mean,
            percentile_high=mean,
            p_one_sided=1.0 if mean <= 0.0 else 0.0,
            z0=None,
            acceleration=None,
        )
    star = _one_way_means(d, codes, g, resamples, np.random.default_rng(seed))
    p_low, p_high = _percentile(star, confidence)
    a = jackknife_acceleration(d, codes, g)
    bca = _bca(mean, star, a, confidence)
    if bca is None:
        return ClusterDifference(
            **common,
            low=p_low,
            high=p_high,
            method="percentile",
            supported=True,
            reason=None,
            percentile_low=p_low,
            percentile_high=p_high,
            p_one_sided=at_or_below(star, 0.0),
            z0=None,
            acceleration=a,
        )
    low, high, z0 = bca
    return ClusterDifference(
        **common,
        low=low,
        high=high,
        method="BCa",
        supported=True,
        reason=None,
        percentile_low=p_low,
        percentile_high=p_high,
        p_one_sided=at_or_below(star, 0.0),
        z0=z0,
        acceleration=a,
    )


def cluster_p_at_or_above(
    differences: Sequence[float] | FloatArray,
    clusters: Sequence[Hashable] | npt.NDArray[Any],
    bound: float,
    *,
    seed: int,
    unit: str,
    resamples: int = RESAMPLES,
    min_effective: float = MIN_EFFECTIVE_CLUSTERS,
) -> float:
    """The share of cluster resamples whose mean is at or above `bound` (H2's p-value form).

    Refuses a set the guard does not admit, since an unsupported interval gives no p-value.
    """
    d = _values(differences, rate=False)
    codes, g = _codes(clusters, d.size)
    _, reason = _guard(np.bincount(codes, minlength=g), unit, min_effective)
    if reason is not None:
        raise ValueError(reason)
    if float(np.ptp(d)) <= TOLERANCE:
        return 1.0 if float(d.mean()) >= bound - TOLERANCE else 0.0
    star = _one_way_means(d, codes, g, resamples, np.random.default_rng(seed))
    return at_or_above(star, bound)


@dataclass(frozen=True)
class TwoWayRate:
    """A rate over two crossed units: the crossed interval, the two one-way, and their widest."""

    n: int
    units: tuple[str, str]
    rate: float
    by_first: ClusterRate
    by_second: ClusterRate
    crossed_low: float | None
    crossed_high: float | None
    low: float | None
    high: float | None
    method: Literal["widest", "few events: Wilson on effective clusters", "unsupported"]
    supported: bool
    reason: str | None
    wilson_low: float
    wilson_high: float
    resamples: int
    confidence: float


def two_way_cluster_rate(
    outcomes: Sequence[float] | FloatArray,
    first: Sequence[Hashable] | npt.NDArray[Any],
    second: Sequence[Hashable] | npt.NDArray[Any],
    *,
    seed: int,
    units: tuple[str, str],
    resamples: int = RESAMPLES,
    confidence: float = CONFIDENCE,
    min_effective: float = MIN_EFFECTIVE_CLUSTERS,
) -> TwoWayRate:
    """A rate whose items share two crossed units; the registered interval is the widest."""
    y = _values(outcomes, rate=True)
    fa, a = _codes(first, y.size)
    sb, b = _codes(second, y.size)
    by_first = cluster_rate(
        y,
        fa,
        seed=seed,
        unit=units[0],
        resamples=resamples,
        confidence=confidence,
        min_effective=min_effective,
    )
    by_second = cluster_rate(
        y,
        sb,
        seed=seed + 1,
        unit=units[1],
        resamples=resamples,
        confidence=confidence,
        min_effective=min_effective,
    )
    common: dict[str, Any] = {
        "n": int(y.size),
        "units": units,
        "rate": float(y.mean()),
        "by_first": by_first,
        "by_second": by_second,
        "wilson_low": by_first.wilson_low,
        "wilson_high": by_first.wilson_high,
        "resamples": resamples,
        "confidence": confidence,
    }
    reasons = [r.reason for r in (by_first, by_second) if r.reason is not None]
    if reasons:
        return TwoWayRate(
            **common,
            crossed_low=None,
            crossed_high=None,
            low=None,
            high=None,
            method="unsupported",
            supported=False,
            reason="; ".join(reasons),
        )
    rate = float(y.mean())
    if FEW_EVENTS in (by_first.method, by_second.method):
        eff = min(by_first.effective_clusters, by_second.effective_clusters)
        low, high = wilson_on(rate, eff, confidence)
        return TwoWayRate(
            **common,
            crossed_low=None,
            crossed_high=None,
            low=low,
            high=high,
            method=FEW_EVENTS,
            supported=True,
            reason=None,
        )
    star = _two_way_means(y, fa, a, sb, b, resamples, np.random.default_rng(seed + 2))
    c_low, c_high = _percentile(star, confidence)
    assert by_first.low is not None and by_first.high is not None
    assert by_second.low is not None and by_second.high is not None
    return TwoWayRate(
        **common,
        crossed_low=c_low,
        crossed_high=c_high,
        low=min(c_low, by_first.low, by_second.low),
        high=max(c_high, by_first.high, by_second.high),
        method="widest",
        supported=True,
        reason=None,
    )


@dataclass(frozen=True)
class TwoWayDifference:
    """A paired difference over two crossed units: the widest of three percentile intervals."""

    n: int
    units: tuple[str, str]
    mean: float
    low: float | None
    high: float | None
    crossed_low: float | None
    crossed_high: float | None
    by_first: ClusterDifference
    by_second: ClusterDifference
    p_one_sided: float | None
    method: Literal["widest", "degenerate", "unsupported"]
    supported: bool
    reason: str | None
    resamples: int
    confidence: float


def two_way_cluster_paired(
    differences: Sequence[float] | FloatArray,
    first: Sequence[Hashable] | npt.NDArray[Any],
    second: Sequence[Hashable] | npt.NDArray[Any],
    *,
    seed: int,
    units: tuple[str, str],
    resamples: int = RESAMPLES,
    confidence: float = CONFIDENCE,
    min_effective: float = MIN_EFFECTIVE_CLUSTERS,
) -> TwoWayDifference:
    """Paired differences whose items share two crossed units.

    The interval is the envelope of the crossed percentile interval and each unit's BCa
    interval; the one-sided p-value is the largest of the three shares of resamples at or
    below zero, the most cautious.
    """
    d = _values(differences, rate=False)
    fa, a = _codes(first, d.size)
    sb, b = _codes(second, d.size)
    by_first = cluster_paired(
        d,
        fa,
        seed=seed,
        unit=units[0],
        resamples=resamples,
        confidence=confidence,
        min_effective=min_effective,
    )
    by_second = cluster_paired(
        d,
        sb,
        seed=seed + 1,
        unit=units[1],
        resamples=resamples,
        confidence=confidence,
        min_effective=min_effective,
    )
    mean = float(d.mean())
    common: dict[str, Any] = {
        "n": int(d.size),
        "units": units,
        "mean": mean,
        "by_first": by_first,
        "by_second": by_second,
        "resamples": resamples,
        "confidence": confidence,
    }
    reasons = [r.reason for r in (by_first, by_second) if r.reason is not None]
    if reasons:
        return TwoWayDifference(
            **common,
            low=None,
            high=None,
            crossed_low=None,
            crossed_high=None,
            p_one_sided=None,
            method="unsupported",
            supported=False,
            reason="; ".join(reasons),
        )
    if float(np.ptp(d)) <= TOLERANCE:
        return TwoWayDifference(
            **common,
            low=mean,
            high=mean,
            crossed_low=mean,
            crossed_high=mean,
            p_one_sided=1.0 if mean <= 0.0 else 0.0,
            method="degenerate",
            supported=True,
            reason=None,
        )
    star = _two_way_means(d, fa, a, sb, b, resamples, np.random.default_rng(seed + 2))
    c_low, c_high = _percentile(star, confidence)
    assert by_first.low is not None and by_first.high is not None
    assert by_second.low is not None and by_second.high is not None
    assert by_first.p_one_sided is not None and by_second.p_one_sided is not None
    return TwoWayDifference(
        **common,
        low=min(c_low, by_first.low, by_second.low),
        high=max(c_high, by_first.high, by_second.high),
        crossed_low=c_low,
        crossed_high=c_high,
        p_one_sided=max(at_or_below(star, 0.0), by_first.p_one_sided, by_second.p_one_sided),
        method="widest",
        supported=True,
        reason=None,
    )
