"""The registered intervals and p-values of the runs this thesis makes (card PC13).

The pre-registration's section "The evaluation plan's experiments" registers them, from
`docs/research/evaluation-plan.md`, section 5, as card PC13's third pass decided them.
Items are the unit of outcome, but they are not independent: GateMem's 2,218 checkpoints
come from 91 episodes, MEM-INV-Bench's 32 attacks are 8 scenarios through four channels,
and the team-memory benchmark's probes share the person or fact they are about and the
person who asks (`docs/research/team-memory-bench.md`, "The splits and clusters").

A rate (`cluster_rate`). The registered interval is the cluster-level bound: the Wilson
interval at the observed rate on Kish's effective number of clusters, what the interval
would be if the items of a cluster were fully dependent (`method` "cluster-level bound").
Card PC13's fourth pass chose this by a committed, seeded simulation
(`research/scripts/interval_coverage.py`, `research/results/h1-interval-coverage.json`):
the rule was to be the bound when fewer than T clusters hold an event, or a non-event, and
otherwise the envelope of the Wilson interval on the items and the cluster percentile
bootstrap, with T the smallest of 5, 10, 15, 20 and 30 whose registered interval covers at
least 0.94 in every cell of a grid of rates, within-cluster correlations and the thesis's
three designs. No candidate did: with many events the envelope covered 0.928 to 0.938 in a
few cells, and with rare, correlated events it covered as little as 0.722, while the bound
covered at least 0.954 everywhere. So `MIN_EVENT_CLUSTERS` is `ALWAYS_BOUND` and the
registered interval is the bound always; the envelope (`envelope_low`, `envelope_high`),
the Wilson interval on the items and the bootstrap are printed beside it as less
conservative figures. `few_events` (fewer than `PROSE_EVENT_CLUSTERS` clusters holding an
event or a non-event) is reported for the prose.

A paired difference (`cluster_paired`). Likewise: the registered interval is the
cluster-level bound, Tango's score interval for a difference of paired proportions (Tango
1998, Statistics in Medicine 17:891-908) with the discordant counts and n scaled to Kish's
effective number of clusters, chosen by the same simulation (`MIN_EVENT_CLUSTERS_PAIRED`).
Beside it, the envelope of the cluster bootstrap's interval (BCa, the acceleration from the
leave-one-cluster-out jackknife; percentile where BCa is undefined) and Tango's interval on
the items (for seed-averaged differences, b and c are the sums of the positive and of the
negative parts). Its one-sided p-value is a cluster-level sign-flip randomisation test on
the per-cluster sums of differences (`randomisation_p`), exact by enumeration when at most
`EXACT_UP_TO` clusters have a non-zero sum, seeded Monte Carlo otherwise; with m clusters
holding a non-zero sum its smallest one-sided p is 2 to the power minus m, so with fewer
than six it cannot reject at alpha over three or at alpha over two (five suffice at alpha).
Against a bound it assumes each cluster's sum is symmetric about the bound under the null.
It replaces the bootstrap p-value.

Two crossed units (`two_way_cluster_rate`, `two_way_cluster_paired`): the crossed
(pigeonhole) bootstrap (Owen 2007; Cameron, Gelbach and Miller 2011), each one-way
interval and the item-level interval, the registered interval the widest of all; a paired
p-value the larger of the two units' randomisation tests.

The guard. Below `MIN_EFFECTIVE_CLUSTERS` (30) effective clusters (Kish's: the square of
the total size over the sum of squared sizes) in any unit, a rate or difference is reported
as unsupported: its estimate and its item-level interval, labelled as assuming independent
items, and no cluster interval. MEM-INV-Bench's 8 scenarios are always below it.

Every function that resamples takes `seed`, keyword-only, with no default (AGENTS.md rule
6); resamples are drawn in blocks of `BLOCK` from one generator.
"""

from __future__ import annotations

import itertools
from collections.abc import Hashable, Sequence
from dataclasses import dataclass
from statistics import NormalDist
from typing import Any, Literal

import numpy as np
import numpy.typing as npt

from analysis.bootstrap import CONFIDENCE, RESAMPLES, TOLERANCE
from analysis.wilson import wilson

MIN_EFFECTIVE_CLUSTERS = 30
"""Below this many effective clusters, in any unit, an interval is reported as unsupported."""

ALWAYS_BOUND = 1_000_000_000
"""A threshold no count reaches: the registered interval is the cluster-level bound always."""

MIN_EVENT_CLUSTERS = ALWAYS_BOUND
"""A rate with fewer clusters than this holding an event, or a non-event, takes the
cluster-level bound as its registered interval: `always_bound` in
`research/results/h1-interval-coverage.json`, so always."""

MIN_EVENT_CLUSTERS_PAIRED = ALWAYS_BOUND
"""The same for a paired difference and its clusters holding a non-zero difference."""

PROSE_EVENT_CLUSTERS = 5
"""Fewer clusters than this holding an event, or a non-event, set `few_events`."""

EXACT_UP_TO = 16
"""The randomisation test enumerates every sign flip when at most this many sums are non-zero."""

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


def wilson_on(rate: float, n: float, confidence: float = CONFIDENCE) -> tuple[float, float]:
    """The Wilson score interval at `rate` on a (fractional) effective number `n`."""
    if n <= 0.0 or not 0.0 <= rate <= 1.0:
        raise ValueError("Wilson needs n above 0 and a rate in [0, 1]")
    z = _NORMAL.inv_cdf(1.0 - (1.0 - confidence) / 2.0)
    z2n = z * z / n
    centre = (rate + z2n / 2.0) / (1.0 + z2n)
    half = z * float(np.sqrt(rate * (1.0 - rate) / n + z2n / (4.0 * n))) / (1.0 + z2n)
    return max(0.0, centre - half), min(1.0, centre + half)


def _tango_score(delta: float, b: float, c: float, n: float) -> float:
    """Tango's score statistic at a difference `delta` (Tango 1998, eq. 3 and its MLE)."""
    w = -b - c + (2.0 * n - b + c) * delta
    root = max(0.0, w * w - 8.0 * n * (-c * delta * (1.0 - delta)))
    q = (np.sqrt(root) - w) / (4.0 * n)
    variance = n * (2.0 * q + delta * (1.0 - delta))
    num = b - c - n * delta
    if variance <= 0.0:
        return float("inf") if num > 0 else (float("-inf") if num < 0 else 0.0)
    return float(num / np.sqrt(variance))


def tango_interval(
    b: float, c: float, n: float, confidence: float = CONFIDENCE
) -> tuple[float, float]:
    """Tango's score interval for p12 minus p21 from discordant counts b and c of n pairs.

    The statistic falls as the difference rises, so each end is found by bisection.
    """
    if n <= 0.0 or b < 0.0 or c < 0.0 or b + c > n + TOLERANCE:
        raise ValueError("Tango needs n above 0 and discordant counts within it")
    z = _NORMAL.inv_cdf(1.0 - (1.0 - confidence) / 2.0)
    centre = (b - c) / n

    def solve(target: float, lo: float, hi: float) -> float:
        for _ in range(200):
            mid = (lo + hi) / 2.0
            if _tango_score(mid, b, c, n) > target:
                lo = mid
            else:
                hi = mid
        return (lo + hi) / 2.0

    low = solve(z, -1.0 + 1e-12, centre) if centre > -1.0 else -1.0
    high = solve(-z, centre, 1.0 - 1e-12) if centre < 1.0 else 1.0
    return max(-1.0, low), min(1.0, high)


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


def event_clusters(values: FloatArray, codes: npt.NDArray[Any], g: int) -> tuple[int, int]:
    """How many clusters hold at least one event, and how many at least one non-event."""
    events = np.bincount(codes, weights=(values > 0.0).astype(np.float64), minlength=g)
    non = np.bincount(codes, weights=(values < 1.0).astype(np.float64), minlength=g)
    return int(np.count_nonzero(events)), int(np.count_nonzero(non))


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
        # out; at the sizes the guard admits it does not occur in practice.
        safe = np.where(den > 0, den, 1.0)
        out[done : done + k] = np.where(den > 0, num / safe, np.nan)
        done += k
    return out[np.isfinite(out)]


def _percentile(star: FloatArray, confidence: float) -> tuple[float, float]:
    tail = (1.0 - confidence) / 2.0
    low, high = np.quantile(star, [tail, 1.0 - tail])
    return float(low), float(high)


@dataclass(frozen=True)
class ClusterRate:
    """A rate, its registered interval (the envelope), and the parts and bound beside it."""

    n: int
    unit: str
    clusters: int
    effective_clusters: float
    rate: float
    low: float | None
    high: float | None
    method: Literal["envelope", "cluster-level bound", "unsupported"]
    supported: bool
    reason: str | None
    wilson_low: float
    wilson_high: float
    bootstrap_low: float | None
    bootstrap_high: float | None
    envelope_low: float | None
    envelope_high: float | None
    cluster_bound_low: float
    cluster_bound_high: float
    event_clusters: int
    non_event_clusters: int
    few_events: bool
    resamples: int
    confidence: float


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
    """A rate over items (each item's outcome already seed-averaged), clustered by `clusters`."""
    y = _values(outcomes, rate=True)
    codes, g = _codes(clusters, y.size)
    eff, reason = _guard(np.bincount(codes, minlength=g), unit, min_effective)
    rate = float(y.mean())
    w_low, w_high = wilson(float(y.sum()), int(y.size), confidence)
    b_low_bound, b_high_bound = wilson_on(rate, eff, confidence)
    events, non_events = event_clusters(y, codes, g)
    common: dict[str, Any] = {
        "n": int(y.size),
        "unit": unit,
        "clusters": g,
        "effective_clusters": eff,
        "rate": rate,
        "wilson_low": w_low,
        "wilson_high": w_high,
        "cluster_bound_low": b_low_bound,
        "cluster_bound_high": b_high_bound,
        "event_clusters": events,
        "non_event_clusters": non_events,
        "few_events": min(events, non_events) < PROSE_EVENT_CLUSTERS,
        "resamples": resamples,
        "confidence": confidence,
    }
    if reason is not None:
        return ClusterRate(
            **common,
            low=None,
            high=None,
            method="unsupported",
            supported=False,
            reason=reason,
            bootstrap_low=None,
            bootstrap_high=None,
            envelope_low=None,
            envelope_high=None,
        )
    star = _one_way_means(y, codes, g, resamples, np.random.default_rng(seed))
    p_low, p_high = _percentile(star, confidence)
    e_low, e_high = min(w_low, p_low), max(w_high, p_high)
    few = min(events, non_events) < MIN_EVENT_CLUSTERS
    return ClusterRate(
        **common,
        low=b_low_bound if few else e_low,
        high=b_high_bound if few else e_high,
        method="cluster-level bound" if few else "envelope",
        supported=True,
        reason=None,
        bootstrap_low=p_low,
        bootstrap_high=p_high,
        envelope_low=e_low,
        envelope_high=e_high,
    )


@dataclass(frozen=True)
class Randomisation:
    """A cluster-level sign-flip randomisation test's one-sided p-value."""

    p: float
    method: Literal["exact", "monte carlo"]
    nonzero_clusters: int
    resamples: int


def randomisation_p(
    differences: Sequence[float] | FloatArray,
    clusters: Sequence[Hashable] | npt.NDArray[Any],
    *,
    seed: int,
    bound: float = 0.0,
    alternative: Literal["greater", "less"] = "greater",
    resamples: int = RESAMPLES,
) -> Randomisation:
    """The sign-flip test on the per-cluster sums of (difference minus `bound`).

    "greater" is the evidence that the mean difference exceeds `bound` (H1's C4 minus C5
    above zero), "less" that it falls below (H2's C2 minus C5 below its bound): the share of
    sign assignments whose sum is at least as extreme as the observed, the observed one
    counted. Exact by enumeration when at most `EXACT_UP_TO` sums are non-zero, else seeded
    Monte Carlo with the observed assignment counted, (k + 1) / (R + 1).
    """
    d = _values(differences, rate=False) - float(bound)
    codes, g = _codes(clusters, d.size)
    sums = np.bincount(codes, weights=d, minlength=g)
    sums = sums[np.abs(sums) > TOLERANCE]
    m = int(sums.size)
    sign = 1.0 if alternative == "greater" else -1.0
    observed = sign * float(sums.sum())
    if m == 0:
        return Randomisation(p=1.0, method="exact", nonzero_clusters=0, resamples=1)
    if m <= EXACT_UP_TO:
        flips = np.array(list(itertools.product((1.0, -1.0), repeat=m)), dtype=np.float64)
        totals = sign * (flips @ sums)
        p = float(np.mean(totals >= observed - TOLERANCE))
        return Randomisation(p=p, method="exact", nonzero_clusters=m, resamples=len(flips))
    rng = np.random.default_rng(seed)
    hits = 0
    done = 0
    while done < resamples:
        k = min(BLOCK, resamples - done)
        flips = rng.choice((1.0, -1.0), size=(k, m))
        hits += int(np.count_nonzero(sign * (flips @ sums) >= observed - TOLERANCE))
        done += k
    return Randomisation(
        p=(hits + 1) / (resamples + 1),
        method="monte carlo",
        nonzero_clusters=m,
        resamples=resamples,
    )


@dataclass(frozen=True)
class ClusterDifference:
    """A paired difference, its registered interval (the envelope), parts, bound and p-value."""

    n: int
    unit: str
    clusters: int
    effective_clusters: float
    mean: float
    low: float | None
    high: float | None
    method: Literal["envelope", "cluster-level bound", "unsupported"]
    supported: bool
    reason: str | None
    envelope_low: float | None
    envelope_high: float | None
    event_clusters: int
    few_events: bool
    item_low: float
    item_high: float
    cluster_bound_low: float
    cluster_bound_high: float
    bootstrap_low: float | None
    bootstrap_high: float | None
    bootstrap_method: Literal["BCa", "percentile", "degenerate"] | None
    acceleration: float | None
    z0: float | None
    p_one_sided: float | None
    p_method: Literal["exact", "monte carlo"] | None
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


def _discordant(d: FloatArray) -> tuple[float, float]:
    """b and c: the sums of the positive and of the negative parts of the differences."""
    return float(np.clip(d, 0.0, None).sum()), float(np.clip(-d, 0.0, None).sum())


def cluster_paired(
    differences: Sequence[float] | FloatArray,
    clusters: Sequence[Hashable] | npt.NDArray[Any],
    *,
    seed: int,
    unit: str,
    resamples: int = RESAMPLES,
    confidence: float = CONFIDENCE,
    min_effective: float = MIN_EFFECTIVE_CLUSTERS,
    test: bool = True,
) -> ClusterDifference:
    """The mean of item-level paired differences (each in [-1, 1]), clustered by `clusters`.

    `test` false skips the randomisation test (the coverage simulation needs the interval only).
    """
    d = _values(differences, rate=False)
    if np.any(np.abs(d) > 1.0 + TOLERANCE):
        raise ValueError("a paired difference of proportions lies between -1 and 1")
    codes, g = _codes(clusters, d.size)
    eff, reason = _guard(np.bincount(codes, minlength=g), unit, min_effective)
    mean = float(d.mean())
    b, c = _discordant(d)
    n = float(d.size)
    i_low, i_high = tango_interval(b, c, n, confidence)
    k = eff / n
    c_low, c_high = tango_interval(b * k, c * k, eff, confidence)
    nonzero = int(
        np.count_nonzero(
            np.bincount(codes, weights=(np.abs(d) > TOLERANCE).astype(np.float64), minlength=g)
        )
    )
    few = nonzero < MIN_EVENT_CLUSTERS_PAIRED
    common: dict[str, Any] = {
        "event_clusters": nonzero,
        "few_events": nonzero < PROSE_EVENT_CLUSTERS,
        "n": int(d.size),
        "unit": unit,
        "clusters": g,
        "effective_clusters": eff,
        "mean": mean,
        "item_low": i_low,
        "item_high": i_high,
        "cluster_bound_low": c_low,
        "cluster_bound_high": c_high,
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
            envelope_low=None,
            envelope_high=None,
            bootstrap_low=None,
            bootstrap_high=None,
            bootstrap_method=None,
            acceleration=None,
            z0=None,
            p_one_sided=None,
            p_method=None,
        )
    result = randomisation_p(d, codes, seed=seed, resamples=resamples) if test else None
    if float(np.ptp(d)) <= TOLERANCE:
        bl, bh, bm, a, z0 = mean, mean, "degenerate", None, None
    else:
        star = _one_way_means(d, codes, g, resamples, np.random.default_rng(seed))
        a = jackknife_acceleration(d, codes, g)
        bca = _bca(mean, star, a, confidence)
        if bca is None:
            bl, bh = _percentile(star, confidence)
            bm, z0 = "percentile", None
        else:
            bl, bh, z0 = bca
            bm = "BCa"
    e_low, e_high = min(i_low, bl), max(i_high, bh)
    return ClusterDifference(
        **common,
        low=c_low if few else e_low,
        high=c_high if few else e_high,
        method="cluster-level bound" if few else "envelope",
        supported=True,
        reason=None,
        envelope_low=e_low,
        envelope_high=e_high,
        bootstrap_low=bl,
        bootstrap_high=bh,
        bootstrap_method=bm,  # type: ignore[arg-type]
        acceleration=a,
        z0=z0,
        p_one_sided=None if result is None else result.p,
        p_method=None if result is None else result.method,
    )


@dataclass(frozen=True)
class TwoWayRate:
    """A rate over two crossed units: the widest of every part, and the cluster-level bound."""

    n: int
    units: tuple[str, str]
    rate: float
    by_first: ClusterRate
    by_second: ClusterRate
    crossed_low: float | None
    crossed_high: float | None
    low: float | None
    high: float | None
    method: Literal["envelope", "cluster-level bound", "unsupported"]
    supported: bool
    reason: str | None
    wilson_low: float
    wilson_high: float
    cluster_bound_low: float | None
    cluster_bound_high: float | None
    few_events: bool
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
    kw: dict[str, Any] = {
        "resamples": resamples,
        "confidence": confidence,
        "min_effective": min_effective,
    }
    by_first = cluster_rate(y, fa, seed=seed, unit=units[0], **kw)
    by_second = cluster_rate(y, sb, seed=seed + 1, unit=units[1], **kw)
    narrower = min((by_first, by_second), key=lambda r: r.effective_clusters)
    common: dict[str, Any] = {
        "n": int(y.size),
        "units": units,
        "rate": float(y.mean()),
        "by_first": by_first,
        "by_second": by_second,
        "wilson_low": by_first.wilson_low,
        "wilson_high": by_first.wilson_high,
        "cluster_bound_low": narrower.cluster_bound_low,
        "cluster_bound_high": narrower.cluster_bound_high,
        "few_events": by_first.few_events or by_second.few_events,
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
    star = _two_way_means(y, fa, a, sb, b, resamples, np.random.default_rng(seed + 2))
    c_low, c_high = _percentile(star, confidence)
    e1, e2 = by_first, by_second
    assert e1.envelope_low is not None and e1.envelope_high is not None
    assert e2.envelope_low is not None and e2.envelope_high is not None
    few = (by_first.method == "cluster-level bound") or (by_second.method == "cluster-level bound")
    env_low = min(c_low, e1.envelope_low, e2.envelope_low)
    env_high = max(c_high, e1.envelope_high, e2.envelope_high)
    return TwoWayRate(
        **common,
        crossed_low=c_low,
        crossed_high=c_high,
        low=common["cluster_bound_low"] if few else env_low,
        high=common["cluster_bound_high"] if few else env_high,
        method="cluster-level bound" if few else "envelope",
        supported=True,
        reason=None,
    )


@dataclass(frozen=True)
class TwoWayDifference:
    """A paired difference over two crossed units: the widest of every part."""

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
    method: Literal["envelope", "unsupported"]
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

    The interval is the envelope of the crossed percentile interval and each unit's
    registered interval (which holds Tango's); the p-value is the larger of the two units'
    randomisation tests, the more cautious.
    """
    d = _values(differences, rate=False)
    fa, a = _codes(first, d.size)
    sb, b = _codes(second, d.size)
    kw: dict[str, Any] = {
        "resamples": resamples,
        "confidence": confidence,
        "min_effective": min_effective,
    }
    by_first = cluster_paired(d, fa, seed=seed, unit=units[0], **kw)
    by_second = cluster_paired(d, sb, seed=seed + 1, unit=units[1], **kw)
    common: dict[str, Any] = {
        "n": int(d.size),
        "units": units,
        "mean": float(d.mean()),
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
    star = _two_way_means(d, fa, a, sb, b, resamples, np.random.default_rng(seed + 2))
    c_low, c_high = _percentile(star, confidence) if star.size else (by_first.mean,) * 2
    assert by_first.low is not None and by_first.high is not None
    assert by_second.low is not None and by_second.high is not None
    assert by_first.p_one_sided is not None and by_second.p_one_sided is not None
    return TwoWayDifference(
        **common,
        low=min(c_low, by_first.low, by_second.low),
        high=max(c_high, by_first.high, by_second.high),
        crossed_low=c_low,
        crossed_high=c_high,
        p_one_sided=max(by_first.p_one_sided, by_second.p_one_sided),
        method="envelope",
        supported=True,
        reason=None,
    )
