"""The cluster bootstrap (card PC13; the pre-registration's "The evaluation plan's experiments").

Items are not independent: GateMem's checkpoints come from 91 episodes, MEM-INV-Bench's
attacks from 8 scenarios, and the team-memory benchmark's probes share the person or fact
they are about and the person who asks. Every interval of the runs this thesis makes is
therefore a cluster bootstrap: a rate by `cluster_rate`, a paired difference by
`cluster_paired` (BCa, the acceleration from the leave-one-cluster-out jackknife), and on
the team-memory benchmark the two-unit versions, `two_way_cluster_rate` and
`two_way_cluster_paired`, whose interval is the widest of the crossed interval and the two
one-way ones. A rate or difference resting on fewer than `MIN_EFFECTIVE_CLUSTERS` effective
clusters (Kish's) is reported as unsupported, with no cluster interval. These tests run on
planted data with known structure; no benchmark data is read.
"""

from __future__ import annotations

import inspect
from typing import Any

import numpy as np
import pytest

from analysis.cluster import (
    FEW_EVENTS,
    MIN_EFFECTIVE_CLUSTERS,
    MIN_EVENT_CLUSTERS,
    cluster_p_at_or_above,
    cluster_paired,
    cluster_rate,
    effective_clusters,
    two_way_cluster_paired,
    two_way_cluster_rate,
)
from analysis.wilson import wilson


def _wilson_eff(rate: float, n: float) -> tuple[float, float]:
    """The Wilson score interval at `rate` on a (fractional) effective n, by its formula."""
    z = 1.959963984540054
    z2n = z * z / n
    centre = (rate + z2n / 2.0) / (1.0 + z2n)
    half = z * (rate * (1.0 - rate) / n + z2n / (4.0 * n)) ** 0.5 / (1.0 + z2n)
    return max(0.0, centre - half), min(1.0, centre + half)


def span(r: Any) -> tuple[float, float]:
    """A supported result's interval, typed."""
    assert r.low is not None and r.high is not None
    return float(r.low), float(r.high)


def test_the_guard_is_thirty_effective_clusters_and_five_event_clusters() -> None:
    assert MIN_EFFECTIVE_CLUSTERS == 30
    assert MIN_EVENT_CLUSTERS == 5


def test_kish_effective_number_by_hand() -> None:
    # (1 + 1 + 2) squared over (1 + 1 + 4).
    assert effective_clusters([1, 1, 2]) == pytest.approx(16 / 6)
    assert effective_clusters([5] * 12) == pytest.approx(12.0)
    assert effective_clusters([100, 1, 1, 1]) == pytest.approx(103**2 / 10003)


def test_every_resampling_function_takes_a_seed_with_no_default() -> None:
    for fn in (
        cluster_rate,
        cluster_paired,
        two_way_cluster_rate,
        two_way_cluster_paired,
        cluster_p_at_or_above,
    ):
        seed = inspect.signature(fn).parameters["seed"]
        assert seed.default is inspect.Parameter.empty, fn.__name__
        assert seed.kind is inspect.Parameter.KEYWORD_ONLY, fn.__name__


def test_items_each_their_own_cluster_give_about_the_item_level_interval() -> None:
    rng = np.random.default_rng(1)
    outcomes = (rng.random(400) < 0.3).astype(float)
    r = cluster_rate(outcomes, list(range(400)), seed=7, unit="item", resamples=4000)
    assert r.supported and r.method == "percentile"
    w_low, w_high = wilson(outcomes.sum(), 400)
    low, high = span(r)
    assert abs((high - low) - (w_high - w_low)) < 0.02
    assert low < r.rate < high
    # The Wilson interval is reported beside it, labelled as assuming independent items.
    assert (r.wilson_low, r.wilson_high) == pytest.approx((w_low, w_high))


def test_perfectly_clustered_outcomes_widen_the_interval_to_the_number_of_clusters() -> None:
    rng = np.random.default_rng(2)
    per_cluster = (rng.random(40) < 0.3).astype(float)
    outcomes = np.repeat(per_cluster, 10)
    clusters = np.repeat(np.arange(40), 10)
    r = cluster_rate(outcomes, clusters, seed=3, unit="episode", resamples=4000)
    assert r.supported and r.clusters == 40 and r.effective_clusters == pytest.approx(40.0)
    independent = wilson(outcomes.sum(), 400)
    as_forty = wilson(per_cluster.sum(), 40)
    low, high = span(r)
    width = high - low
    assert width > 2 * (independent[1] - independent[0])
    assert abs(width - (as_forty[1] - as_forty[0])) < 0.06


def test_eight_scenarios_are_too_few_and_the_rate_is_unsupported() -> None:
    # MEM-INV-Bench's shape: 32 attacks, 8 scenarios through four channels.
    outcomes = [1.0, 0.0, 0.0, 1.0] * 8
    clusters = [f"s{k // 4}" for k in range(32)]
    r = cluster_rate(outcomes, clusters, seed=1, unit="scenario")
    assert not r.supported and r.method == "unsupported"
    assert r.low is None and r.high is None
    assert r.rate == pytest.approx(0.5)
    assert r.reason is not None and "8.0 effective clusters by scenario" in r.reason
    assert "fewer than 30" in r.reason
    # The item-level Wilson interval is still given, labelled as assuming independence.
    assert r.wilson_low is not None and r.wilson_low < 0.5 < r.wilson_high


def test_one_large_cluster_among_many_is_unsupported_too() -> None:
    sizes = [300] + [1] * 30
    clusters = [g for g, n in enumerate(sizes) for _ in range(n)]
    outcomes = [float(k % 2) for k in range(len(clusters))]
    r = cluster_rate(outcomes, clusters, seed=1, unit="episode")
    assert r.clusters == 31
    assert r.effective_clusters < MIN_EFFECTIVE_CLUSTERS
    assert not r.supported


def test_the_same_seed_gives_the_same_interval_and_another_seed_another() -> None:
    rng = np.random.default_rng(4)
    outcomes = (rng.random(300) < 0.2).astype(float)
    clusters = rng.integers(0, 60, size=300)
    a = cluster_rate(outcomes, clusters, seed=11, unit="episode", resamples=2000)
    b = cluster_rate(outcomes, clusters, seed=11, unit="episode", resamples=2000)
    c = cluster_rate(outcomes, clusters, seed=12, unit="episode", resamples=2000)
    assert a == b
    assert (a.low, a.high) != (c.low, c.high)


def test_a_rate_with_no_event_gets_wilson_on_effective_clusters_never_zero_width() -> None:
    r = cluster_rate([0.0] * 120, [k // 2 for k in range(120)], seed=1, unit="episode")
    assert r.supported and r.method == FEW_EVENTS
    low, high = span(r)
    assert low == 0.0 and r.rate == 0.0 and high > 0.0
    assert (low, high) == pytest.approx(_wilson_eff(0.0, 60.0))


def test_one_event_in_761_is_not_narrower_than_wilson_on_items() -> None:
    # H4's shape: 761 items over 91 episodes, one leak.
    clusters = [k % 91 for k in range(761)]
    outcomes = [1.0] + [0.0] * 760
    r = cluster_rate(outcomes, clusters, seed=1, unit="episode")
    assert r.method == FEW_EVENTS and r.supported
    low, high = span(r)
    items = wilson(1.0, 761)
    assert low > 0.0
    assert high - low >= items[1] - items[0]
    assert (low, high) == pytest.approx(_wilson_eff(1 / 761, r.effective_clusters))


def test_few_non_event_clusters_take_the_wilson_rule_too() -> None:
    clusters = [k % 60 for k in range(600)]
    outcomes = [0.0 if k in (0, 1, 2) else 1.0 for k in range(600)]
    r = cluster_rate(outcomes, clusters, seed=1, unit="episode")
    assert r.method == FEW_EVENTS


def test_five_event_clusters_take_the_bootstrap() -> None:
    clusters = [k % 60 for k in range(600)]
    outcomes = [1.0 if k < 5 else 0.0 for k in range(600)]
    r = cluster_rate(outcomes, clusters, seed=1, unit="episode")
    assert r.method == "percentile"


def test_inputs_are_checked() -> None:
    with pytest.raises(ValueError, match="same length"):
        cluster_rate([1.0, 0.0], ["a"], seed=1, unit="episode")
    with pytest.raises(ValueError, match="between 0 and 1"):
        cluster_rate([1.5, 0.0], ["a", "b"], seed=1, unit="episode")
    with pytest.raises(ValueError, match="non-empty"):
        cluster_rate([], [], seed=1, unit="episode")


def test_a_planted_clustered_effect_is_found_and_a_planted_null_is_not() -> None:
    rng = np.random.default_rng(5)
    clusters = np.repeat(np.arange(50), 8)
    effect = np.repeat(rng.normal(0.3, 0.1, 50), 8) + rng.normal(0, 0.2, 400)
    r = cluster_paired(effect, clusters, seed=2, unit="episode", resamples=4000)
    assert r.supported and r.method == "BCa"
    assert span(r)[0] > 0 and r.p_one_sided is not None and r.p_one_sided < 0.01
    null = np.repeat(rng.normal(0.0, 0.1, 50), 8) + rng.normal(0, 0.2, 400)
    n = cluster_paired(null, clusters, seed=2, unit="episode", resamples=4000)
    assert span(n)[0] < 0 < span(n)[1]


def test_the_acceleration_is_the_leave_one_cluster_out_jackknife() -> None:
    differences = [0.0, 1.0, 1.0, 0.0, 1.0, -1.0, 0.0, 1.0, 1.0, 1.0, 0.0, 0.0]
    clusters = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5]
    r = cluster_paired(
        differences, clusters, seed=1, unit="episode", resamples=500, min_effective=2
    )
    d = np.array(differences).reshape(6, 2)
    sums, sizes = d.sum(axis=1), np.full(6, 2.0)
    jack = (sums.sum() - sums) / (sizes.sum() - sizes)
    u = jack.mean() - jack
    expected = float((u**3).sum() / (6.0 * (u**2).sum() ** 1.5))
    assert r.acceleration == pytest.approx(expected)


def test_a_difference_on_few_clusters_is_unsupported() -> None:
    r = cluster_paired([0.5] * 4 + [0.0] * 4, [0, 0, 1, 1, 2, 2, 3, 3], seed=1, unit="scenario")
    assert not r.supported and r.low is None and "fewer than 30" in (r.reason or "")


def test_the_share_of_resamples_at_or_above_a_bound() -> None:
    clusters = np.repeat(np.arange(40), 5)
    rng = np.random.default_rng(6)
    differences = np.repeat(rng.normal(0.02, 0.01, 40), 5)
    far = cluster_p_at_or_above(differences, clusters, 0.5, seed=1, unit="episode")
    near = cluster_p_at_or_above(differences, clusters, 0.0, seed=1, unit="episode")
    assert far == pytest.approx(0.0) and near == pytest.approx(1.0)


def test_the_cluster_interval_holds_its_coverage_where_wilson_does_not() -> None:
    """Planted null with a cluster effect: 30 clusters of 10 items, true rate 0.3."""
    rng = np.random.default_rng(8)
    covered_cluster = covered_wilson = 0
    trials = 150
    clusters = np.repeat(np.arange(30), 10)
    for t in range(trials):
        p = np.clip(rng.normal(0.3, 0.18, 30), 0.0, 1.0)
        outcomes = (rng.random(300) < np.repeat(p, 10)).astype(float)
        truth = 0.3
        r = cluster_rate(outcomes, clusters, seed=t, unit="episode", resamples=1500)
        if r.low is not None and r.high is not None and r.low <= truth <= r.high:
            covered_cluster += 1
        w = wilson(outcomes.sum(), 300)
        if w[0] <= truth <= w[1]:
            covered_wilson += 1
    assert covered_cluster / trials >= 0.85
    assert covered_wilson / trials < covered_cluster / trials - 0.1


def test_two_units_report_the_widest_of_the_crossed_and_one_way_intervals() -> None:
    rng = np.random.default_rng(9)
    n = 600
    subjects = rng.integers(0, 200, size=n)
    askers = rng.integers(0, 40, size=n)
    asker_effect = rng.normal(0, 0.15, 40)
    p = np.clip(0.3 + asker_effect[askers], 0, 1)
    outcomes = (rng.random(n) < p).astype(float)
    r = two_way_cluster_rate(
        outcomes, subjects, askers, seed=3, units=("subject", "asker"), resamples=3000
    )
    assert r.supported and r.method == "widest"
    assert r.by_first.unit == "subject" and r.by_second.unit == "asker"
    assert r.crossed_low is not None and r.crossed_high is not None
    first, second = span(r.by_first), span(r.by_second)
    assert span(r)[0] == min(r.crossed_low, first[0], second[0])
    assert span(r)[1] == max(r.crossed_high, first[1], second[1])
    # The asker effect makes the asker-clustered interval wider than the subject-clustered.
    assert (second[1] - second[0]) > (first[1] - first[0])


def test_two_units_are_unsupported_when_either_unit_is_too_few() -> None:
    n = 400
    subjects = list(range(n))
    askers = [k % 6 for k in range(n)]
    outcomes = [float(k % 3 == 0) for k in range(n)]
    r = two_way_cluster_rate(outcomes, subjects, askers, seed=1, units=("subject", "asker"))
    assert not r.supported and r.low is None
    assert r.reason is not None and "by asker" in r.reason


def test_two_unit_paired_difference_has_a_one_sided_p_value() -> None:
    rng = np.random.default_rng(10)
    n = 500
    subjects = rng.integers(0, 250, size=n)
    askers = rng.integers(0, 50, size=n)
    differences = rng.normal(0.2, 0.3, n)
    r = two_way_cluster_paired(
        differences, subjects, askers, seed=4, units=("subject", "asker"), resamples=3000
    )
    assert r.supported and span(r)[0] > 0 and r.p_one_sided is not None and r.p_one_sided < 0.01
