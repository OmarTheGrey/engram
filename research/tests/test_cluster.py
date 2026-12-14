"""The registered intervals and p-values of the runs this thesis makes (card PC13, third pass).

Items are not independent: GateMem's checkpoints come from 91 episodes, MEM-INV-Bench's
attacks from 8 scenarios, and the team-memory benchmark's probes share the person or fact
they are about and the person who asks. So, as the pre-registration's section "The
evaluation plan's experiments" registers:

- a rate's registered interval is the cluster-level bound (Wilson on Kish's effective number
  of clusters), chosen by the committed coverage simulation
  (research/results/h1-interval-coverage.json), the envelope of the Wilson interval on the
  items and the cluster percentile bootstrap printed beside it;
- a paired difference's is its cluster-level bound (Tango's score interval on the effective
  clusters), the envelope of the cluster BCa and Tango's interval on the items beside it; its
  p-value is a cluster-level sign-flip randomisation test, exact by enumeration when few
  clusters have a non-zero sum, its smallest p 2 to the power minus m;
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


def test_the_guard_is_thirty_effective_clusters_and_the_bound_is_always_registered() -> None:
    from analysis.cluster import ALWAYS_BOUND, MIN_EVENT_CLUSTERS_PAIRED, PROSE_EVENT_CLUSTERS

    assert MIN_EFFECTIVE_CLUSTERS == 30
    # The simulation found no threshold at which the envelope covers everywhere.
    assert MIN_EVENT_CLUSTERS == MIN_EVENT_CLUSTERS_PAIRED == ALWAYS_BOUND
    assert PROSE_EVENT_CLUSTERS == 5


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
    assert r.method == "cluster-level bound" and r.supported
    assert high > low and low <= r.rate <= high
    # The registered interval is the cluster-level bound: Wilson on Kish's effective clusters.
    assert (low, high) == pytest.approx(wilson_on(k / N, r.effective_clusters))
    # Never narrower than Wilson on the items, at either end.
    assert low <= w_low + 1e-12 and high >= w_high - 1e-12
    # The envelope is printed beside it, the less conservative figure.
    assert r.envelope_low is not None and r.envelope_high is not None
    assert r.envelope_low <= w_low + 1e-12 and r.envelope_high >= w_high - 1e-12
    assert r.few_events is (k < 5)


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
    eff = r.effective_clusters
    assert (low, high) == pytest.approx(tango_interval(0.0, 0.0, eff))
    assert (r.item_low, r.item_high) == pytest.approx(tango_interval(0.0, 0.0, float(N)))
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


# Card PC13's fourth pass: Tango against a direct numerical solution, the threshold T from the
# committed simulation, a seeded slice of its grid with the rare, high-correlation cell, and
# the shifted randomisation test's level under unequal cluster sizes.


def _numerical_tango(b: float, c: float, n: float) -> tuple[float, float]:
    """Tango's score interval by direct numerical constrained maximum likelihood."""

    def q_hat(delta: float) -> float:
        lo, hi = max(0.0, -delta) + 1e-12, (1.0 - delta) / 2.0 - 1e-12

        def loglik(q: float) -> float:
            return float(
                b * np.log(q + delta) + c * np.log(q) + (n - b - c) * np.log(1 - 2 * q - delta)
            )

        for _ in range(200):
            m1, m2 = lo + (hi - lo) / 3, hi - (hi - lo) / 3
            if loglik(m1) < loglik(m2):
                lo = m1
            else:
                hi = m2
        return float((lo + hi) / 2)

    def score(delta: float) -> float:
        return float((b - c - n * delta) / np.sqrt(n * (2 * q_hat(delta) + delta * (1 - delta))))

    def solve(target: float, lo: float, hi: float) -> float:
        for _ in range(100):
            mid = (lo + hi) / 2
            lo, hi = (mid, hi) if score(mid) > target else (lo, mid)
        return (lo + hi) / 2

    centre = (b - c) / n
    return solve(Z, -1 + 1e-9, centre), solve(-Z, centre, 1 - 1e-9)


@pytest.mark.parametrize(("b", "c", "n"), [(2.0, 9.0, 20.0), (7.0, 3.0, 50.0), (4.0, 1.0, 761.0)])
def test_tango_matches_a_direct_numerical_solution(b: float, c: float, n: float) -> None:
    assert tango_interval(b, c, n) == pytest.approx(_numerical_tango(b, c, n), abs=2e-4)


def test_tango_on_the_reviewers_case() -> None:
    low, high = tango_interval(2.0, 9.0, 20.0)
    assert low == pytest.approx(-0.602, abs=1e-3) and high == pytest.approx(-0.027, abs=1e-3)


def test_the_thresholds_are_the_committed_simulations() -> None:
    import json
    from pathlib import Path

    from analysis import cluster

    result = json.loads(
        (Path(__file__).resolve().parents[1] / "results" / "h1-interval-coverage.json").read_text()
    )
    for key, constant in (
        ("t_rate", cluster.MIN_EVENT_CLUSTERS),
        ("t_paired", cluster.MIN_EVENT_CLUSTERS_PAIRED),
    ):
        expected = cluster.ALWAYS_BOUND if result[key] == "always_bound" else result[key]
        assert constant == expected, key


def _clustered_sizes(
    rate: float, icc: float, sizes: np.ndarray, rng: np.random.Generator
) -> np.ndarray:
    a = rate * (1.0 / icc - 1.0)
    b = (1.0 - rate) * (1.0 / icc - 1.0)
    p = rng.beta(a, b, size=sizes.size)
    return (rng.random(int(sizes.sum())) < np.repeat(p, sizes)).astype(float)


@pytest.mark.parametrize(("rate", "icc"), [(0.01, 0.5), (0.3, 0.1)])
def test_a_slice_of_the_grid_covers_including_rare_correlated_events(
    rate: float, icc: float
) -> None:
    """60 clusters of 10; the registered interval, under the committed T, covers."""
    rng = np.random.default_rng(20261216)
    sizes = np.full(60, 10)
    clusters = np.repeat(np.arange(60), 10)
    trials = 200
    covered = 0
    for t in range(trials):
        y = _clustered_sizes(rate, icc, sizes, rng)
        low, high = span(cluster_rate(y, clusters, seed=t, unit="episode", resamples=1000))
        covered += low <= rate <= high
    assert covered / trials >= 0.94 - 2 * (0.94 * 0.06 / trials) ** 0.5


def test_a_slice_of_the_paired_grid_covers_rare_correlated_differences() -> None:
    rng = np.random.default_rng(20261217)
    sizes = np.full(60, 10)
    clusters = np.repeat(np.arange(60), 10)
    trials, truth = 200, 0.01 - 0.005
    covered = 0
    for t in range(trials):
        d = _clustered_sizes(0.01, 0.5, sizes, rng) - _clustered_sizes(0.005, 0.5, sizes, rng)
        r = cluster_paired(d, clusters, seed=t, unit="episode", resamples=1000, test=False)
        low, high = span(r)
        covered += low <= truth <= high
    assert covered / trials >= 0.94 - 2 * (0.94 * 0.06 / trials) ** 0.5


def test_the_shifted_randomisation_test_holds_its_level_under_unequal_cluster_sizes() -> None:
    """H2's form: the evidence that the difference falls below a bound it equals, rare events."""
    rng = np.random.default_rng(20261218)
    sizes = rng.integers(2, 21, size=70)
    clusters = np.repeat(np.arange(70), sizes)
    trials, rejected = 300, 0
    for t in range(trials):
        d = _clustered_sizes(0.05, 0.3, sizes, rng) - _clustered_sizes(0.02, 0.3, sizes, rng)
        result = randomisation_p(d, clusters, seed=t, bound=0.03, alternative="less", resamples=999)
        rejected += result.p <= 0.05
    assert rejected / trials <= 0.05 + 2 * (0.05 * 0.95 / trials) ** 0.5


def test_the_smallest_p_is_two_to_the_minus_m() -> None:
    # m clusters with a non-zero sum, all positive: the smallest one-sided p is 2 ** -m.
    for m in (3, 5, 6):
        d = [1.0] * m + [0.0] * (N - m)
        result = randomisation_p(d, CLUSTERS, seed=1)
        assert result.p == pytest.approx(2.0**-m)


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
