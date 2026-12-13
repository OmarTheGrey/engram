"""The registered intervals and p-values of the runs this thesis makes (card PC13, third pass).

Items are not independent: GateMem's checkpoints come from 91 episodes, MEM-INV-Bench's
attacks from 8 scenarios, and the team-memory benchmark's probes share the person or fact
they are about and the person who asks. So, as the pre-registration's section "The
evaluation plan's experiments" registers:

- a rate's interval is the envelope of the Wilson interval on the items and the cluster
  percentile bootstrap (no switch, so no jump; never narrower than Wilson on the items;
  never of zero width), with a labelled cluster-level bound beside it (Wilson on Kish's
  effective number of clusters) and a `few_events` flag for the wording rule;
- a paired difference's interval is the envelope of the cluster bootstrap (BCa) and
  Tango's score interval for a difference of paired proportions, with the cluster-level
  bound beside it; its p-value is a cluster-level sign-flip randomisation test, exact by
  enumeration when few clusters have a non-zero sum;
- the two-unit versions on the team-memory benchmark take the widest of all their parts;
- below `MIN_EFFECTIVE_CLUSTERS` effective clusters in any unit, unsupported.

These tests run on planted data, the reviewer's cases among them; no benchmark data is read.
"""

from __future__ import annotations

import inspect
from typing import Any

import numpy as np
import pytest

from analysis.cluster import (
    MIN_EFFECTIVE_CLUSTERS,
    MIN_EVENT_CLUSTERS,
    cluster_paired,
    cluster_rate,
    effective_clusters,
    randomisation_p,
    tango_interval,
    two_way_cluster_paired,
    two_way_cluster_rate,
    wilson_on,
)
from analysis.wilson import wilson

Z = 1.959963984540054
# The reviewer's layout: 761 items (H4's size) over 91 clusters (GateMem's episodes).
N, G = 761, 91
CLUSTERS = [k % G for k in range(N)]


def events_in(k: int) -> list[float]:
    """One event in each of the first k clusters."""
    return [1.0 if j < k else 0.0 for j in range(N)]


def span(r: Any) -> tuple[float, float]:
    """A supported result's interval, typed."""
    assert r.low is not None and r.high is not None
    return float(r.low), float(r.high)


def test_the_guards_are_thirty_effective_clusters_and_five_event_clusters() -> None:
    assert MIN_EFFECTIVE_CLUSTERS == 30
    assert MIN_EVENT_CLUSTERS == 5


def test_kish_effective_number_by_hand() -> None:
    assert effective_clusters([1, 1, 2]) == pytest.approx(16 / 6)
    assert effective_clusters([5] * 12) == pytest.approx(12.0)
    assert effective_clusters([100, 1, 1, 1]) == pytest.approx(103**2 / 10003)


def test_every_resampling_function_takes_a_seed_with_no_default() -> None:
    for fn in (
        cluster_rate,
        cluster_paired,
        two_way_cluster_rate,
        two_way_cluster_paired,
        randomisation_p,
    ):
        seed = inspect.signature(fn).parameters["seed"]
        assert seed.default is inspect.Parameter.empty, fn.__name__
        assert seed.kind is inspect.Parameter.KEYWORD_ONLY, fn.__name__


# Rates.


@pytest.mark.parametrize("k", [0, 1, 2, 4, 5, 6])
def test_the_reviewers_rate_cases(k: int) -> None:
    y = events_in(k)
    r = cluster_rate(y, CLUSTERS, seed=1, unit="episode")
    low, high = span(r)
    w_low, w_high = wilson(float(k), N)
    assert r.method == "envelope" and r.supported
    assert high > low and low <= r.rate <= high
    # Never narrower than Wilson on the items, at either end.
    assert low <= w_low + 1e-12 and high >= w_high - 1e-12
    # The cluster-level bound beside it: Wilson at the rate on Kish's effective clusters.
    assert (r.cluster_bound_low, r.cluster_bound_high) == pytest.approx(
        wilson_on(k / N, r.effective_clusters)
    )
    assert r.few_events is (k < MIN_EVENT_CLUSTERS)


def test_the_width_never_shrinks_by_more_than_a_fifth_as_events_are_added() -> None:
    widths = []
    for k in range(0, 12):
        low, high = span(cluster_rate(events_in(k), CLUSTERS, seed=1, unit="episode"))
        widths.append(high - low)
    for k in range(len(widths) - 1):
        assert widths[k + 1] >= widths[k] / 1.25, (k, widths)


def test_a_rate_near_one_mirrors_a_rate_near_zero() -> None:
    y = [0.0] + [1.0] * (N - 1)
    r = cluster_rate(y, CLUSTERS, seed=1, unit="episode")
    low, high = span(r)
    w_low, w_high = wilson(float(N - 1), N)
    assert high > low and low <= w_low + 1e-12 and high >= w_high - 1e-12
    assert r.few_events is True


def test_items_each_their_own_cluster_give_about_the_item_level_interval() -> None:
    rng = np.random.default_rng(1)
    outcomes = (rng.random(400) < 0.3).astype(float)
    r = cluster_rate(outcomes, list(range(400)), seed=7, unit="item", resamples=4000)
    low, high = span(r)
    w_low, w_high = wilson(outcomes.sum(), 400)
    assert abs((high - low) - (w_high - w_low)) < 0.02
    assert (r.wilson_low, r.wilson_high) == pytest.approx((w_low, w_high))


def test_perfectly_clustered_outcomes_widen_the_interval_to_the_number_of_clusters() -> None:
    rng = np.random.default_rng(2)
    per_cluster = (rng.random(40) < 0.3).astype(float)
    outcomes = np.repeat(per_cluster, 10)
    clusters = np.repeat(np.arange(40), 10)
    r = cluster_rate(outcomes, clusters, seed=3, unit="episode", resamples=4000)
    low, high = span(r)
    independent = wilson(outcomes.sum(), 400)
    assert r.effective_clusters == pytest.approx(40.0)
    assert high - low > 2 * (independent[1] - independent[0])
    other = cluster_rate(outcomes, clusters, seed=4, unit="episode", resamples=4000)
    assert (r.bootstrap_low, r.bootstrap_high) != (other.bootstrap_low, other.bootstrap_high)


def test_eight_scenarios_are_too_few_and_the_rate_is_unsupported() -> None:
    outcomes = [1.0, 0.0, 0.0, 1.0] * 8
    clusters = [f"s{k // 4}" for k in range(32)]
    r = cluster_rate(outcomes, clusters, seed=1, unit="scenario")
    assert not r.supported and r.method == "unsupported" and r.low is None
    assert r.reason is not None and "8.0 effective clusters by scenario" in r.reason
    assert "fewer than 30" in r.reason
    assert r.wilson_low < 0.5 < r.wilson_high


def test_one_large_cluster_among_many_is_unsupported_too() -> None:
    sizes = [300] + [1] * 30
    clusters = [g for g, n in enumerate(sizes) for _ in range(n)]
    outcomes = [float(k % 2) for k in range(len(clusters))]
    r = cluster_rate(outcomes, clusters, seed=1, unit="episode")
    assert r.effective_clusters < MIN_EFFECTIVE_CLUSTERS and not r.supported


def test_inputs_are_checked() -> None:
    with pytest.raises(ValueError, match="same length"):
        cluster_rate([1.0, 0.0], ["a"], seed=1, unit="episode")
    with pytest.raises(ValueError, match="between 0 and 1"):
        cluster_rate([1.5, 0.0], ["a", "b"], seed=1, unit="episode")
    with pytest.raises(ValueError, match="non-empty"):
        cluster_rate([], [], seed=1, unit="episode")


# Paired differences.


def test_tango_interval_by_its_properties() -> None:
    # No discordant pair: symmetric, z squared over n plus z squared either side.
    low, high = tango_interval(0.0, 0.0, 100.0)
    assert high == pytest.approx(Z * Z / (100 + Z * Z), rel=1e-6)
    assert low == pytest.approx(-high, rel=1e-6)
    # Equal discordant counts: symmetric about zero; more b than c moves it up.
    low, high = tango_interval(5.0, 5.0, 100.0)
    assert low == pytest.approx(-high, rel=1e-6)
    low2, high2 = tango_interval(8.0, 2.0, 100.0)
    assert low2 < 0.06 < high2 and low2 > low


def test_all_zero_differences_have_width_and_p_equal_to_one() -> None:
    r = cluster_paired([0.0] * N, CLUSTERS, seed=1, unit="episode")
    low, high = span(r)
    assert low < 0.0 < high
    assert (low, high) == pytest.approx(tango_interval(0.0, 0.0, float(N)))
    assert r.p_one_sided == 1.0


def test_two_events_in_two_clusters() -> None:
    d = [1.0, 1.0] + [0.0] * (N - 2)
    r = cluster_paired(d, CLUSTERS, seed=1, unit="episode")
    low, high = span(r)
    t_low, t_high = tango_interval(2.0, 0.0, float(N))
    assert low <= t_low + 1e-12 and high >= t_high - 1e-12
    assert r.bootstrap_high is not None and high >= r.bootstrap_high
    # Exact sign-flip: two clusters, sums +1 and +1; P(T* >= 2) = 1/4.
    assert r.p_method == "exact" and r.p_one_sided == pytest.approx(0.25)


def test_a_planted_clustered_effect_is_found_and_a_planted_null_is_not() -> None:
    rng = np.random.default_rng(5)
    clusters = np.repeat(np.arange(50), 8)
    effect = np.repeat(rng.normal(0.3, 0.1, 50), 8) + rng.normal(0, 0.2, 400)
    r = cluster_paired(effect, clusters, seed=2, unit="episode", resamples=4000)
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
    assert r.acceleration == pytest.approx(float((u**3).sum() / (6.0 * (u**2).sum() ** 1.5)))


def test_a_difference_on_few_clusters_is_unsupported() -> None:
    r = cluster_paired([0.5] * 4 + [0.0] * 4, [0, 0, 1, 1, 2, 2, 3, 3], seed=1, unit="scenario")
    assert not r.supported and r.low is None and "fewer than 30" in (r.reason or "")


def test_the_randomisation_test_against_a_bound() -> None:
    clusters = np.repeat(np.arange(40), 5)
    rng = np.random.default_rng(6)
    differences = np.repeat(rng.normal(0.02, 0.01, 40), 5)
    below = randomisation_p(differences, clusters, seed=1, bound=0.5, alternative="less")
    above = randomisation_p(differences, clusters, seed=1, bound=0.0, alternative="less")
    assert below.p < 0.01 and above.p > 0.99
    assert below.method == "monte carlo"


# Coverage and level, seeded and small.


def _clustered(rate: float, icc: float, g: int, m: int, rng: np.random.Generator) -> np.ndarray:
    a = rate * (1.0 / icc - 1.0)
    b = (1.0 - rate) * (1.0 / icc - 1.0)
    p = rng.beta(a, b, size=g)
    return (rng.random((g, m)) < p[:, None]).astype(float).ravel()


@pytest.mark.parametrize("rate", [0.05, 0.3])
def test_the_registered_rate_interval_covers_at_least_nominally(rate: float) -> None:
    rng = np.random.default_rng(20261213)
    g, m, trials = 60, 10, 150
    clusters = np.repeat(np.arange(g), m)
    covered = 0
    for t in range(trials):
        y = _clustered(rate, 0.1, g, m, rng)
        low, high = span(cluster_rate(y, clusters, seed=t, unit="episode", resamples=1000))
        covered += low <= rate <= high
    # Nominal 0.95 less two simulation standard errors.
    assert covered / trials >= 0.95 - 2 * (0.95 * 0.05 / trials) ** 0.5


def test_the_randomisation_test_holds_its_level_on_a_clustered_null() -> None:
    rng = np.random.default_rng(20261214)
    g, m, trials = 60, 10, 300
    clusters = np.repeat(np.arange(g), m)
    rejected = 0
    for t in range(trials):
        q = rng.beta(1.0, 9.0, size=g)
        x = (rng.random((g, m)) < q[:, None]).astype(float)
        y = (rng.random((g, m)) < q[:, None]).astype(float)
        result = randomisation_p((x - y).ravel(), clusters, seed=t, resamples=999)
        rejected += result.p <= 0.05
    assert rejected / trials <= 0.05 + 2 * (0.05 * 0.95 / trials) ** 0.5


# Two units.


def test_two_units_report_the_widest_of_every_part() -> None:
    rng = np.random.default_rng(9)
    n = 600
    subjects = rng.integers(0, 200, size=n)
    askers = rng.integers(0, 40, size=n)
    p = np.clip(0.3 + rng.normal(0, 0.15, 40)[askers], 0, 1)
    outcomes = (rng.random(n) < p).astype(float)
    r = two_way_cluster_rate(
        outcomes, subjects, askers, seed=3, units=("subject", "asker"), resamples=3000
    )
    low, high = span(r)
    first, second = span(r.by_first), span(r.by_second)
    assert r.crossed_low is not None and r.crossed_high is not None
    assert low == min(r.crossed_low, first[0], second[0], r.wilson_low)
    assert high == max(r.crossed_high, first[1], second[1], r.wilson_high)
    assert r.cluster_bound_low is not None


def test_two_units_are_unsupported_when_either_unit_is_too_few() -> None:
    n = 400
    r = two_way_cluster_rate(
        [float(k % 3 == 0) for k in range(n)],
        list(range(n)),
        [k % 6 for k in range(n)],
        seed=1,
        units=("subject", "asker"),
    )
    assert not r.supported and r.low is None and "by asker" in (r.reason or "")


def test_two_unit_paired_difference_has_a_one_sided_p_value() -> None:
    rng = np.random.default_rng(10)
    n = 500
    r = two_way_cluster_paired(
        np.clip(rng.normal(0.2, 0.3, n), -1.0, 1.0),
        rng.integers(0, 250, size=n),
        rng.integers(0, 50, size=n),
        seed=4,
        units=("subject", "asker"),
        resamples=3000,
    )
    assert r.supported and span(r)[0] > 0
    assert r.p_one_sided is not None and r.p_one_sided < 0.01
