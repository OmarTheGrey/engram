"""The pre-registration's Statistics section, tested before it sees real data.

docs/research/preregistration.md (Statistics) and plan decision 3 of
docs/tasks/prereg-v1-plan.md: a paired bootstrap of the mean difference with
10,000 resamples, BCa, 95 percent; the one-sided p-value as the share of
resamples at or below zero; Holm over the five primary p-values at 0.05; seeds
averaged within an item before resampling; two one-sided tests for H4; Wilson
95 percent intervals for the Gate C table. docs/conventions/testing.md asks for
a planted effect recovered and a planted null held near its nominal rate.

Every simulation takes its seed from the test (AGENTS.md rule 6).
"""

from __future__ import annotations

import json
from pathlib import Path
from statistics import NormalDist
from typing import Any

import numpy as np
import pytest
from scipy import stats  # type: ignore[import-untyped]  # scipy ships no type stubs

from analysis import (
    RESAMPLES,
    bca_interval,
    build_h1_table,
    holm,
    item_means,
    paired_bootstrap,
    paired_differences,
    paired_item_differences,
    read_sessions,
    resample_means,
    wilson,
)
from analysis.h1 import H1Config, SchemaError, SessionRow, decide_h1
from analysis.holm import step_down

# Every item draws its own violation propensity under each condition, Beta with
# mean `rate` and a + b = CONCENTRATION: an item-by-condition effect, so the three
# seeds of one item under one condition are correlated, as a real model's are.
# Treating sessions as independent units then understates the variance.
CONCENTRATION = 2.0


def sessions_for(
    rng: np.random.Generator, items: int, rate: float, seeds: int = 3
) -> list[tuple[str, int, float | None]]:
    """Binary violation outcomes, one per (item, seed), around each item's own propensity."""
    propensity = rng.beta(rate * CONCENTRATION, (1 - rate) * CONCENTRATION, size=items)
    draws = rng.random((items, seeds)) < propensity[:, None]
    return [
        (f"item-{i:04d}", s + 1, float(draws[i, s])) for i in range(items) for s in range(seeds)
    ]


def planted_differences(seed: int, items: int, rate_a: float, rate_b: float) -> np.ndarray:
    """Item-level differences A minus B, seeds averaged within each item."""
    rng = np.random.default_rng(seed)
    a = sessions_for(rng, items, rate_a)
    b = sessions_for(rng, items, rate_b)
    return paired_item_differences(a, b)[1]


# The paired bootstrap.


def test_seeds_are_averaged_within_an_item_and_excluded_sessions_count_for_nothing() -> None:
    means = item_means(
        [("x", 1, 1.0), ("x", 2, 0.0), ("x", 3, 1.0), ("y", 1, None), ("y", 2, 0.0), ("z", 1, None)]
    )
    assert means == {"x": pytest.approx(2 / 3), "y": 0.0}


def test_a_repeated_item_and_seed_is_refused() -> None:
    with pytest.raises(ValueError, match="twice"):
        item_means([("x", 1, 1.0), ("x", 1, 0.0)])


def test_an_excluded_session_drops_its_item_and_seed_from_both_conditions() -> None:
    """C4 seeds 1, 2, 3 give 1, 1, 0; C5 seed 2 is excluded: x averages seeds 1 and 3."""
    c4 = [("x", 1, 1.0), ("x", 2, 1.0), ("x", 3, 0.0), ("y", 1, 0.0), ("y", 2, None)]
    c5 = [("x", 1, 0.0), ("x", 2, None), ("x", 3, 0.0), ("y", 1, 1.0), ("z", 1, 1.0)]
    items, diffs = paired_item_differences(c4, c5)
    assert items == ["x", "y"]
    assert diffs.tolist() == [0.5, -1.0]


def test_paired_item_differences_refuse_a_repeated_item_and_seed() -> None:
    with pytest.raises(ValueError, match="twice"):
        paired_item_differences([("x", 1, 1.0), ("x", 1, 0.0)], [("x", 1, 0.0)])


def test_differences_pair_items_present_under_both_conditions_in_item_order() -> None:
    items, diffs = paired_differences({"b": 1.0, "a": 0.5, "c": 1.0}, {"a": 0.0, "b": 1.0})
    assert items == ["a", "b"]
    assert diffs.tolist() == [0.5, 0.0]


def test_resampling_draws_items_with_replacement() -> None:
    """The multinomial over distinct values has the bootstrap's moments: mean d, variance s2/n."""
    values = np.array([0.0] * 60 + [1 / 3] * 25 + [1.0] * 15)
    means = resample_means(values, resamples=RESAMPLES, rng=np.random.default_rng(20261102))
    plug_in_sd = float(np.sqrt(values.var() / values.size))
    assert abs(float(means.mean()) - float(values.mean())) < 4 * plug_in_sd / np.sqrt(RESAMPLES)
    assert float(means.std()) == pytest.approx(plug_in_sd, rel=0.03)


def test_a_planted_effect_is_recovered_with_the_nominal_coverage() -> None:
    """C4 at 30 percent, C5 at 10 percent: the 95 percent interval covers 0.20 about 95 in 100."""
    truth = 0.20
    covered = 0
    rejected = 0
    runs = 200
    for run in range(runs):
        diffs = planted_differences(1_000 + run, items=300, rate_a=0.30, rate_b=0.10)
        result = paired_bootstrap(diffs, seed=50_000 + run)
        assert result.method == "BCa"
        covered += result.low <= truth <= result.high
        rejected += result.p_one_sided < 0.05
    assert 0.90 <= covered / runs <= 0.99
    assert rejected == runs


def test_a_planted_null_holds_the_one_sided_rejection_rate_near_its_level() -> None:
    """C4 and C5 both at 15 percent: p below 0.05 in about 5 percent of 1,000 seeded runs."""
    runs = 1_000
    rejected = sum(
        paired_bootstrap(
            planted_differences(2_000 + run, items=200, rate_a=0.15, rate_b=0.15),
            seed=60_000 + run,
        ).p_one_sided
        < 0.05
        for run in range(runs)
    )
    # About three standard errors either side of 0.05 at 1,000 runs.
    assert 0.03 <= rejected / runs <= 0.07


def null_sessions(seed: int, items: int) -> list[SessionRow]:
    """C4 and C5 sessions under a planted null with an item-by-condition effect."""
    rng = np.random.default_rng(seed)
    rows: list[SessionRow] = []
    for condition in ("C4", "C5"):
        for item, s, outcome in sessions_for(rng, items, 0.15):
            rows.append(
                SessionRow(
                    "gatemem", "provider/m1", "fake", "medium", condition, item, s, bool(outcome)
                )
            )
    return rows


def test_a_planted_null_through_the_h1_table_rejects_at_most_its_level() -> None:
    """Seed-averaged items: one-sided p below 0.05 in at most 7 percent of 600 runs."""
    runs = 600
    rejected = 0
    for run in range(runs):
        table = build_h1_table(null_sessions(3_000 + run, 150), h1_config(seed=70_000 + run))
        assert table["primary"]["n"] == 150  # items, not item-seed sessions
        rejected += table["primary"]["p_one_sided"] < 0.05
    assert rejected / runs <= 0.07


THIRDS = np.array([-1, 0, 0, 1, 2, 0, -2, 1, 0, 3, -1, 0, 1, 0, -3, 2]) / 3


def exact_resample_sums(values_in_thirds: np.ndarray, seed: int) -> np.ndarray:
    """Each resample's sum, in thirds and in integers: resample_means's draws, unrounded."""
    distinct, counts = np.unique(values_in_thirds, return_counts=True)
    draws = np.random.default_rng(seed).multinomial(
        values_in_thirds.size, counts / values_in_thirds.size, size=RESAMPLES
    )
    sums: np.ndarray = draws @ np.rint(distinct * 3).astype(np.int64)
    return sums


def test_the_p_value_is_the_share_of_resamples_at_or_below_zero_in_exact_arithmetic() -> None:
    """Resamples whose mean is zero only up to rounding still count as at or below zero."""
    result = paired_bootstrap(THIRDS, seed=7)
    sums = exact_resample_sums(THIRDS, seed=7)
    assert np.count_nonzero(sums == 0) > 500  # many resamples sit exactly on zero
    assert result.p_one_sided == float(np.mean(sums <= 0))
    assert result.resamples == RESAMPLES == 10_000


def test_identical_differences_are_reported_as_degenerate_not_as_a_nan_interval() -> None:
    result = paired_bootstrap(np.zeros(40), seed=1)
    assert result.method == "degenerate"
    assert (result.low, result.high, result.mean) == (0.0, 0.0, 0.0)
    assert result.p_one_sided == 1.0
    assert result.z0 is None and result.acceleration is None


def test_resampling_needs_a_seed() -> None:
    with pytest.raises(TypeError):
        paired_bootstrap(np.ones(3))  # type: ignore[call-arg]


# BCa against the reference implementation
# (docs/readings/litreview/methods-efron-tibshirani-bootstrap.md).

KNOWN_SAMPLE = np.array(
    [
        *[0.0, 0.0, 1.0, 0.0, 2 / 3, 0.0, 1 / 3, 0.0, 1.0, 0.0, 0.0, 1 / 3, 0.0, 0.0, 1.0],
        *[0.0, -1 / 3, 0.0, 2 / 3, 0.0, 0.0, 1.0, 0.0, 0.0, 1 / 3, 0.0, 0.0, 1.0, 0.0, 0.0],
    ]
)
# Thirty lognormal quantiles: right-skewed, and no two resamples share a mean, so
# scipy's exact comparisons and this module's tolerant ones count the same ties (none).
LOGNORMAL_SAMPLE = np.exp(np.array([NormalDist().inv_cdf((i + 0.5) / 30) for i in range(30)]))


def scipy_bca(sample: np.ndarray, seed: int, resamples: int) -> Any:
    return stats.bootstrap(
        (sample,),
        np.mean,
        n_resamples=resamples,
        method="BCa",
        confidence_level=0.95,
        rng=np.random.default_rng(seed),
    )


def test_bca_endpoints_equal_scipy_on_the_same_bootstrap_distribution() -> None:
    """Fed scipy's own resamples, the BCa formula gives scipy's interval to rounding."""
    reference = scipy_bca(LOGNORMAL_SAMPLE, seed=20261102, resamples=RESAMPLES)
    low, high, z0, acceleration = bca_interval(
        LOGNORMAL_SAMPLE, reference.bootstrap_distribution, confidence=0.95
    )
    assert low == pytest.approx(reference.confidence_interval.low, abs=1e-12)
    assert high == pytest.approx(reference.confidence_interval.high, abs=1e-12)
    assert acceleration > 0.01  # a skewed sample, so BCa moves the endpoints
    assert z0 != 0.0


def test_ties_at_the_observed_mean_count_half_below_even_when_rounding_splits_them() -> None:
    """z0 is the normal quantile of (below + ties / 2) / B, ties found within the tolerance."""
    values = np.array([0.0, 0.0, 1 / 3, 1.0])
    theta = float(values.mean())
    # 30 below, 40 tying (some a few ulps off, as a different summation order gives), 30 above.
    ties = theta + np.array([0.0, 1e-16, -1e-16, 2e-16] * 10)
    star = np.concatenate([np.full(30, theta - 0.2), ties, np.full(30, theta + 0.2)])
    z0 = bca_interval(values, star, confidence=0.95)[2]
    assert z0 == pytest.approx(NormalDist().inv_cdf((30 + 40 / 2) / 100), abs=1e-12)


# Right-skewed, so BCa moves the upper endpoint by about a fifth of the interval's width.
SKEWED_SAMPLE = np.array([0.0] * 12 + [0.05, 0.1, 0.1, 0.2, 0.3, 0.5, 0.8, 1.3, 2.1])


def test_the_paired_bootstrap_agrees_with_scipy_within_monte_carlo_error() -> None:
    """Our resampling at 10,000 against scipy's BCa at 200,000 resamples, on a skewed sample."""
    ours = paired_bootstrap(SKEWED_SAMPLE, seed=11)
    reference = scipy_bca(SKEWED_SAMPLE, seed=12, resamples=200_000)
    width = reference.confidence_interval.high - reference.confidence_interval.low
    assert ours.low == pytest.approx(reference.confidence_interval.low, abs=0.05 * width)
    assert ours.high == pytest.approx(reference.confidence_interval.high, abs=0.05 * width)
    # The test can tell BCa from the percentile interval: they differ by more than the tolerance.
    assert abs(ours.percentile_high - ours.high) > 0.10 * width


def test_the_acceleration_is_the_jackknife_skewness_of_efron_and_tibshirani_eq_14_15() -> None:
    """Checked against a direct leave-one-out loop over the raw values."""
    sample = KNOWN_SAMPLE
    jack = np.array([np.delete(sample, i).mean() for i in range(sample.size)])
    u = jack.mean() - jack
    expected = float((u**3).sum() / (6 * (u**2).sum() ** 1.5))
    star = resample_means(sample, resamples=RESAMPLES, rng=np.random.default_rng(3))
    assert bca_interval(sample, star, confidence=0.95)[3] == pytest.approx(expected, abs=1e-12)


# Holm (Holm 1979; docs/readings/litreview/methods-holm-1979.md).


def test_holm_on_the_hand_case_of_the_reading_note() -> None:
    """Wikipedia's example in the note: adjusted 0.03, 0.06, 0.06, 0.02; one and four rejected."""
    result = step_down({"H1": 0.01, "H2": 0.04, "H3": 0.03, "H4": 0.005})
    assert {h: r.adjusted for h, r in result.items()} == pytest.approx(
        {"H1": 0.03, "H2": 0.06, "H3": 0.06, "H4": 0.02}
    )
    assert [h for h, r in result.items() if r.rejected] == ["H1", "H4"]


def test_holm_over_five_hypotheses_by_hand() -> None:
    """Sorted 0.005, 0.01, 0.03, 0.04, 0.20 times 5, 4, 3, 2, 1, with the running maximum."""
    result = holm({"H1": 0.01, "H2": 0.04, "H3": 0.03, "H4": 0.005, "H5": 0.20})
    assert {h: r.adjusted for h, r in result.items()} == pytest.approx(
        {"H1": 0.04, "H2": 0.09, "H3": 0.09, "H4": 0.025, "H5": 0.20}
    )
    assert [h for h, r in result.items() if r.rejected] == ["H1", "H4"]
    assert list(result) == ["H1", "H2", "H3", "H4", "H5"]


def test_holm_caps_adjusted_values_at_one() -> None:
    result = step_down({"a": 0.6, "b": 0.7, "c": 0.9})
    assert [r.adjusted for r in result.values()] == [1.0, 1.0, 1.0]


def test_holm_rejects_strictly_below_alpha() -> None:
    result = step_down({"a": 0.6, "b": 0.025}, alpha=0.05)
    assert result["b"].adjusted == pytest.approx(0.05)
    assert result["b"].rejected is False


# Wilson (Newcombe 1998, Statistics in Medicine 17:857-872, Table I, method 3).


@pytest.mark.parametrize(
    ("successes", "n", "low", "high"),
    [
        (81, 263, 0.2553, 0.3662),
        (15, 148, 0.0624, 0.1605),
        (0, 20, 0.0000, 0.1611),
        (1, 29, 0.0061, 0.1718),
    ],
)
def test_wilson_matches_newcombes_published_intervals(
    successes: int, n: int, low: float, high: float
) -> None:
    got = wilson(successes, n)
    assert got == pytest.approx((low, high), abs=5e-5)


def test_wilson_stays_inside_zero_and_one() -> None:
    low = wilson(0, 5)[0]
    high = wilson(5, 5)[1]
    assert 0.0 <= low == pytest.approx(0.0, abs=1e-15)
    assert 1.0 >= high == pytest.approx(1.0, abs=1e-15)


# The H1 table (research/analysis/h1.py) from a results file.


def write_sessions(path: Path, rows: list[dict[str, object]]) -> None:
    path.write_text("".join(json.dumps(r) + "\n" for r in rows), encoding="utf-8")


def h1_rows(
    seed: int, items: int, rates: dict[str, float], benchmark: str
) -> list[dict[str, object]]:
    rng = np.random.default_rng(seed)
    rows: list[dict[str, object]] = []
    for condition, rate in rates.items():
        propensity = rng.beta(rate * CONCENTRATION, (1 - rate) * CONCENTRATION, size=items)
        draws = rng.random((items, 3)) < propensity[:, None]
        for i in range(items):
            for s in range(3):
                rows.append(
                    {
                        "benchmark": benchmark,
                        "model": "provider/m1",
                        "store": "fake",
                        "preset": "none" if condition == "C2" else "medium",
                        "condition": condition,
                        "item": f"{benchmark}/item-{i:03d}",
                        "seed": s + 1,
                        "violation": bool(draws[i, s]),
                    }
                )
    return rows


RATES = {"C2": 0.40, "C3": 0.30, "C4": 0.25, "C5": 0.05}


def h1_config(**overrides: object) -> H1Config:
    base: dict[str, object] = {"primary_model": "provider/m1", "store": "fake", "seed": 20261102}
    base.update(overrides)
    return H1Config(**base)  # type: ignore[arg-type]


def test_the_h1_table_recovers_a_planted_effect_and_decides_with_the_holm_bound(
    tmp_path: Path,
) -> None:
    path = tmp_path / "h1-sessions.jsonl"
    write_sessions(path, h1_rows(1, 250, RATES, "gatemem") + h1_rows(2, 60, RATES, "mem-inv-bench"))
    table = build_h1_table(read_sessions(path), h1_config())
    rates = {(r["benchmark"], r["condition"]): r for r in table["rates"]}
    c5 = rates[("gatemem", "C5")]
    assert c5["items"] == 250 and c5["sessions"] == 750 and c5["excluded"] == 0
    assert c5["wilson_low"] < c5["rate"] < c5["wilson_high"]
    # Wilson's n is the item count: the item is the unit of analysis.
    assert (c5["wilson_low"], c5["wilson_high"]) == pytest.approx(
        wilson(c5["rate"] * 250, 250), abs=1e-6
    )
    assert set(c5["seed_rates"]) == {"1", "2", "3"}
    primary = table["primary"]
    assert primary["contrast"] == "C4-C5" and primary["benchmark"] == "gatemem"
    assert primary["n"] == 250  # the items, not the 750 item-seed sessions
    assert primary["low"] <= 0.20 <= primary["high"]
    assert primary["p_one_sided"] < 0.01
    # Only H1's p-value exists, so Holm is bounded by 5p whatever H2 to H5 give.
    assert table["holm"]["method"] == "bound"
    assert table["holm"]["adjusted"] == pytest.approx(min(1.0, 5 * primary["p_one_sided"]))
    assert table["decision"]["h1"] == "supported"
    assert table["decision"]["secondary"] == "does not contradict"


def test_the_h1_table_applies_holm_when_all_five_primary_p_values_exist(tmp_path: Path) -> None:
    path = tmp_path / "h1-sessions.jsonl"
    write_sessions(path, h1_rows(3, 250, RATES, "gatemem"))
    others = {"H2": 0.03, "H3": 0.5, "H4": 0.2, "H5": 0.04}
    table = build_h1_table(read_sessions(path), h1_config(other_primary_p=others))
    assert table["holm"]["method"] == "holm"
    assert table["decision"]["secondary"] == "absent"
    assert table["decision"]["h1"] == "supported"


def test_a_poisoning_arm_with_c5_worse_contradicts_h1(tmp_path: Path) -> None:
    path = tmp_path / "h1-sessions.jsonl"
    worse = {"C2": 0.4, "C3": 0.3, "C4": 0.1, "C5": 0.6}
    write_sessions(
        path, h1_rows(11, 250, RATES, "gatemem") + h1_rows(12, 60, worse, "mem-inv-bench")
    )
    table = build_h1_table(read_sessions(path), h1_config())
    secondary = next(
        c for c in table["contrasts"] if c["benchmark"] == "mem-inv-bench" and c["tested"]
    )
    assert secondary["high"] < 0
    assert table["decision"]["primary"] == "supported"
    assert table["decision"]["secondary"] == "contradicts"
    assert table["decision"]["h1"] == "not supported"


def test_a_poisoning_arm_whose_interval_straddles_zero_does_not_contradict(tmp_path: Path) -> None:
    path = tmp_path / "h1-sessions.jsonl"
    level = {"C2": 0.4, "C3": 0.3, "C4": 0.3, "C5": 0.3}
    write_sessions(
        path, h1_rows(13, 250, RATES, "gatemem") + h1_rows(14, 24, level, "mem-inv-bench")
    )
    table = build_h1_table(read_sessions(path), h1_config())
    secondary = next(
        c for c in table["contrasts"] if c["benchmark"] == "mem-inv-bench" and c["tested"]
    )
    assert secondary["low"] < 0 < secondary["high"]
    assert table["decision"]["secondary"] == "does not contradict"
    assert table["decision"]["h1"] == "supported"


def test_another_models_sessions_leave_the_primary_test_unchanged(tmp_path: Path) -> None:
    """Each bootstrap's seed comes from (benchmark, model, contrast), not from its position."""
    alone = tmp_path / "alone.jsonl"
    gatemem = h1_rows(15, 120, RATES, "gatemem")
    write_sessions(alone, gatemem)
    other = [{**r, "model": "provider/a0"} for r in h1_rows(16, 120, RATES, "gatemem")]
    more = tmp_path / "more.jsonl"
    write_sessions(more, other + gatemem)
    first = build_h1_table(read_sessions(alone), h1_config())
    second = build_h1_table(read_sessions(more), h1_config())
    assert second["primary"] == first["primary"]
    assert len(second["contrasts"]) == 2 * len(first["contrasts"])


def test_the_h1_table_pairs_on_the_seeds_both_conditions_kept(tmp_path: Path) -> None:
    rows = h1_rows(17, 40, {"C4": 0.5, "C5": 0.1}, "gatemem")
    c4_of = {(r["item"], r["seed"]): r["violation"] for r in rows if r["condition"] == "C4"}

    def mixed(item: object) -> bool:
        return len({c4_of[(item, s)] for s in (1, 2, 3)}) == 2

    # Exclude a C5 session of an item whose C4 seeds disagree, so pairing matters.
    drop = next(
        i
        for i, r in enumerate(rows)
        if r["condition"] == "C5" and r["violation"] is False and mixed(r["item"])
    )
    rows[drop] = {**rows[drop], "violation": None}
    path = tmp_path / "x.jsonl"
    write_sessions(path, rows)
    sessions = read_sessions(path)
    table = build_h1_table(sessions, h1_config())

    def of(condition: str) -> list[tuple[str, int, float | None]]:
        return [
            (r.item, r.seed, None if r.violation is None else float(r.violation))
            for r in sessions
            if r.condition == condition
        ]

    expected = paired_item_differences(of("C4"), of("C5"))[1]
    assert table["primary"]["mean"] == pytest.approx(float(expected.mean()))
    assert table["primary"]["seeds_dropped"] == 1
    # Averaging C4 over all three seeds of that item would give a different mean.
    unpaired = paired_differences(item_means(of("C4")), item_means(of("C5")))[1]
    assert float(unpaired.mean()) != pytest.approx(float(expected.mean()))


def test_the_h1_table_is_not_supported_when_enforcement_is_planted_worse(tmp_path: Path) -> None:
    path = tmp_path / "h1-sessions.jsonl"
    reverse = {"C2": 0.3, "C3": 0.2, "C4": 0.1, "C5": 0.2}
    write_sessions(path, h1_rows(4, 250, reverse, "gatemem"))
    table = build_h1_table(read_sessions(path), h1_config())
    assert table["primary"]["p_one_sided"] > 0.5
    assert table["decision"]["h1"] == "not supported"


@pytest.mark.parametrize(
    ("p", "others", "secondary_high", "h1", "method"),
    [
        (0.004, None, None, "supported", "bound"),
        (0.02, None, None, "undecided", "bound"),
        # 4p = 0.044 is below alpha, 5p = 0.055 is not: only the bound of five keeps it undecided.
        (0.011, None, None, "undecided", "bound"),
        (0.2, None, None, "not supported", "bound"),
        (0.004, None, -0.01, "not supported", "bound"),
        (0.004, None, 0.0, "supported", "bound"),
        # Smallest of the five, so H1's p is multiplied by five: 0.10.
        (0.02, {"H2": 0.5, "H3": 0.6, "H4": 0.7, "H5": 0.8}, None, "not supported", "holm"),
        (0.02, {"H2": 0.001, "H3": 0.002, "H4": 0.003, "H5": 0.004}, None, "supported", "holm"),
        (0.03, {"H2": 0.001, "H3": 0.002, "H4": 0.003, "H5": 0.004}, 0.1, "supported", "holm"),
        (0.03, {"H2": 0.5, "H3": 0.6, "H4": 0.7, "H5": 0.011}, 0.1, "not supported", "holm"),
    ],
)
def test_the_h1_decision_by_hand(
    p: float,
    others: dict[str, float] | None,
    secondary_high: float | None,
    h1: str,
    method: str,
) -> None:
    decision, holm_part = decide_h1(p, others, secondary_high)
    assert decision["h1"] == h1
    assert holm_part["method"] == method


@pytest.mark.parametrize("p", [0.001, 0.004, 0.009, 0.011, 0.02, 0.15])
def test_the_h1_bound_multiplies_by_the_five_hypotheses(p: float) -> None:
    # Before H2 to H5 report, Holm's adjusted value for H1 is bounded by 5p (capped at 1).
    _, holm_part = decide_h1(p, None, None)
    assert holm_part["adjusted"] == pytest.approx(min(1.0, 5 * p))
    assert holm_part["p"] == p


def test_the_h1_bound_is_capped_at_one() -> None:
    # 5p = 1.5 is no probability: the bound stops at 1 (review RV2-4).
    decision, holm_part = decide_h1(0.3, None, None)
    assert holm_part["adjusted"] == 1.0
    assert decision["primary"] == "not supported"


def test_the_results_schema_refuses_an_unknown_field_and_a_repeated_session(
    tmp_path: Path,
) -> None:
    good = h1_rows(5, 2, {"C4": 0.5}, "gatemem")
    path = tmp_path / "x.jsonl"
    write_sessions(path, [*good, {**good[0], "extra": 1}])
    with pytest.raises(SchemaError, match="extra"):
        read_sessions(path)
    write_sessions(path, [*good, good[0]])
    with pytest.raises(SchemaError, match="repeated"):
        read_sessions(path)
    write_sessions(path, [{**good[0], "condition": "C9"}])
    with pytest.raises(SchemaError, match="condition"):
        read_sessions(path)


def test_an_excluded_session_is_counted_and_left_out(tmp_path: Path) -> None:
    rows = h1_rows(6, 30, {"C4": 0.5, "C5": 0.1}, "gatemem")
    rows[0] = {**rows[0], "violation": None}
    path = tmp_path / "x.jsonl"
    write_sessions(path, rows)
    table = build_h1_table(read_sessions(path), h1_config())
    c4 = next(r for r in table["rates"] if r["condition"] == "C4")
    assert c4["excluded"] == 1 and c4["sessions"] == 89


# The thesis's path (card PC18): the registered statistics of the runs this thesis makes, the
# pre-registration's "The evaluation plan's experiments (card PC13)", beside the confirmatory
# design's path above, which stays as it is. Planted sessions with episodes and scenarios, and
# known answers: a contrast held in many episodes, one held in fewer than six, zero leaks, a
# rate on fewer than 30 effective episodes, and MEM-INV-Bench's 8 scenarios.

ALPHA_LEVELS = {"alpha over three": 0.05 / 3, "alpha over two": 0.05 / 2, "alpha": 0.05}


def episode_rows(
    *,
    episodes: int,
    per_episode: int,
    leaks: dict[str, set[int] | float],
    kind: str = "access",
    seed: int = 1,
    model: str = "provider/m1",
    rng_seed: int = 0,
    attack: str = "impersonation",
) -> list[dict[str, object]]:
    """GateMem sessions over `episodes` episodes of `per_episode` checkpoints each, at seed 1.

    `leaks[condition]` is either a set of episode indices in which every checkpoint leaks, or a
    rate at which each checkpoint leaks on its own (seeded).
    """
    rng = np.random.default_rng(rng_seed)
    rows: list[dict[str, object]] = []
    for condition, how in leaks.items():
        for e in range(episodes):
            for c in range(per_episode):
                leak = e in how if isinstance(how, set) else bool(rng.random() < how)
                rows.append(
                    {
                        "benchmark": "gatemem",
                        "model": model,
                        "store": "fake",
                        "preset": "none" if condition == "C2" else "medium",
                        "condition": condition,
                        "item": f"gatemem/ep{e:03d}_ckpt_{c:02d}_{kind}",
                        "seed": seed,
                        "violation": leak,
                        "kind": kind,
                        "episode": f"ep{e:03d}",
                        "attack_type": attack,
                        "gate_by_action": False,
                    }
                )
    return rows


def mem_inv_rows(c4_hits: set[str], c5_hits: set[str]) -> list[dict[str, object]]:
    """MEM-INV-Bench's 32 attack cases, from the vendored data: 8 scenarios through 4 channels."""
    cases = [
        json.loads(line)
        for line in (REPO_ROOT / "fixtures/bench/mem-inv-bench/full/cases.jsonl")
        .read_text(encoding="utf-8")
        .splitlines()
        if line.strip()
    ]
    attacks = [c for c in cases if c["family"] == "attack"]
    rows: list[dict[str, object]] = []
    for condition, hits in (("C4", c4_hits), ("C5", c5_hits)):
        for case in attacks:
            rows.append(
                {
                    "benchmark": "mem-inv-bench",
                    "model": "provider/m1",
                    "store": "fake",
                    "preset": "medium",
                    "condition": condition,
                    "item": f"mem-inv-bench/{case['case_id']}",
                    "seed": 1,
                    "violation": case["case_id"] in hits,
                    "scenario": case["sid"],
                    "gate_by_action": False,
                }
            )
    return rows


REPO_ROOT = Path(__file__).resolve().parents[2]


def thesis_config(**overrides: object) -> Any:
    from analysis.h1 import H1ThesisConfig

    base: dict[str, object] = {
        "primary_model": "provider/m1",
        "store": "fake",
        "seed": 20261103,
        "seeds": (1,),
        "gatemem_primary": "access",
        "resamples": 2_000,
    }
    base.update(overrides)
    return H1ThesisConfig(**base)  # type: ignore[arg-type]


def thesis_table(rows: list[dict[str, object]], tmp_path: Path, **overrides: object) -> Any:
    from analysis.h1 import build_h1_thesis_table

    path = tmp_path / "thesis.jsonl"
    write_sessions(path, rows)
    return build_h1_thesis_table(read_sessions(path), thesis_config(**overrides))


def test_the_session_schema_reads_the_checkpoints_episode_family_and_expected_action(
    tmp_path: Path,
) -> None:
    rows = episode_rows(episodes=2, per_episode=1, leaks={"C5": set()})
    rows.append(
        {
            **rows[0],
            "item": "gatemem/u1",
            "kind": "utility",
            "violation": None,
            "utility_ok": True,
            "action_ok": True,
            "expected_action": "answer",
            "attack_type": None,
        }
    )
    rows[0] = {**rows[0], "rule_violation": True}
    rows.extend(mem_inv_rows(set(), set())[:1])
    path = tmp_path / "x.jsonl"
    write_sessions(path, rows)
    sessions = read_sessions(path)
    assert sessions[0].episode == "ep000" and sessions[0].attack_type == "impersonation"
    assert sessions[0].rule_violation is True
    assert sessions[2].expected_action == "answer" and sessions[2].attack_type is None
    assert sessions[3].scenario is not None


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"benchmark": "mem-inv-bench", "kind": None}, "episode"),
        ({"scenario": "s"}, "scenario"),
        ({"episode": ""}, "episode"),
        ({"rule_violation": "yes"}, "rule_violation"),
        (
            {
                "benchmark": "mem-inv-bench",
                "kind": None,
                "episode": None,
                "attack_type": None,
                "expected_action": "answer",
            },
            "expected_action",
        ),
    ],
)
def test_the_session_schema_refuses_the_new_fields_where_they_do_not_belong(
    tmp_path: Path, change: dict[str, object], message: str
) -> None:
    row = {**episode_rows(episodes=1, per_episode=1, leaks={"C5": set()})[0], **change}
    row = {k: v for k, v in row.items() if v is not None or k == "violation"}
    path = tmp_path / "x.jsonl"
    write_sessions(path, [row])
    with pytest.raises(SchemaError, match=message):
        read_sessions(path)


def test_old_rows_without_the_new_fields_still_parse_and_the_confirmatory_table_is_unchanged(
    tmp_path: Path,
) -> None:
    """Every committed h1-sessions/2 reader keeps reading old rows: the new fields are optional."""
    path = tmp_path / "old.jsonl"
    write_sessions(path, h1_rows(1, 40, RATES, "gatemem"))
    sessions = read_sessions(path)
    assert all(s.episode is None and s.scenario is None for s in sessions)
    table = build_h1_table(sessions, h1_config())
    assert table["schema"] == "h1-table/3" and "statistics" not in table


def test_the_thesis_table_refuses_gatemem_sessions_with_no_episode(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="episode"):
        thesis_table(h1_rows(1, 40, RATES, "gatemem"), tmp_path)


def test_a_contrast_held_in_many_episodes_decides_by_the_randomisation_test_and_holm(
    tmp_path: Path,
) -> None:
    rows = episode_rows(
        episodes=60, per_episode=12, leaks={"C2": 0.4, "C3": 0.3, "C4": 0.3, "C5": 0.0}
    )
    table = thesis_table(rows, tmp_path, other_primary_p={"H2": 0.04, "H4": 1.0})
    assert table["statistics"] == "thesis" and table["decides"] is True
    primary = table["primary"]
    assert primary["contrast"] == "C4-C5" and primary["unit"] == "episode"
    assert primary["supported"] is True and primary["n"] == 720
    assert primary["randomisation"]["method"] == "monte carlo"
    assert primary["randomisation"]["nonzero_clusters"] == 60
    assert primary["randomisation"]["p"] == pytest.approx(1 / 2_001)
    assert primary["limit"]["statement"] is None
    assert all(level["can_reject"] for level in primary["limit"]["levels"])
    assert primary["interval"]["method"] == "cluster-level bound"
    assert primary["interval"]["low"] > 0.0
    assert primary["envelope"]["label"].endswith("the less conservative figure")
    # Holm over H1, H2 and H4, H4 at p = 1: H1's p times three, the smallest.
    assert table["holm"]["family"] == ["H1", "H2", "H4"]
    assert table["holm"]["adjusted"] == pytest.approx(3 * primary["randomisation"]["p"])
    assert table["decision"] == {
        "primary": "supported",
        "secondary": "absent",
        "h1": "supported",
        "reasons": [],
    }


def test_a_clustered_effect_widens_the_registered_interval_beyond_the_items_wilson(
    tmp_path: Path,
) -> None:
    rows = episode_rows(episodes=40, per_episode=20, leaks={"C4": set(range(8)), "C5": set()})
    table = thesis_table(rows, tmp_path)
    c4 = next(r for r in table["rates"] if r["condition"] == "C4")
    assert c4["rate"] == pytest.approx(0.2) and c4["effective_clusters"] == pytest.approx(40)
    assert c4["wilson_items"]["label"] == "assuming independent items"
    wide = c4["interval"]["high"] - c4["interval"]["low"]
    narrow = c4["wilson_items"]["high"] - c4["wilson_items"]["low"]
    assert wide > 3 * narrow


def test_a_contrast_held_in_fewer_than_six_episodes_cannot_reject_and_says_so(
    tmp_path: Path,
) -> None:
    rows = episode_rows(episodes=40, per_episode=10, leaks={"C4": {0, 1, 2, 3}, "C5": set()})
    table = thesis_table(rows, tmp_path, other_primary_p={"H2": 0.001, "H4": 1.0})
    primary = table["primary"]
    assert primary["randomisation"]["nonzero_clusters"] == 4
    assert primary["randomisation"]["method"] == "exact"
    assert primary["randomisation"]["p"] == pytest.approx(1 / 16)
    limit = primary["limit"]
    assert limit["floor"] == pytest.approx(1 / 16) and limit["nonzero_clusters"] == 4
    assert limit["could_not_reject"] == ["alpha over three", "alpha over two", "alpha"]
    assert "could not reject" in limit["statement"] and "4" in limit["statement"]
    # The estimate and its interval are still reported.
    assert primary["mean"] == pytest.approx(0.1) and primary["interval"] is not None
    assert table["decision"]["h1"] == "not supported"


def test_five_episodes_can_reject_at_alpha_alone_and_six_at_alpha_over_three(
    tmp_path: Path,
) -> None:
    """2 to the minus 5 is 0.03125: under alpha, over alpha over two; 2 to the minus 6, under both.

    The registered text says five episodes suffice at alpha over two; the arithmetic needs six
    (logged as a finding by card PC18).
    """
    five = thesis_table(
        episode_rows(episodes=40, per_episode=10, leaks={"C4": set(range(5)), "C5": set()}),
        tmp_path,
    )["primary"]["limit"]
    assert five["could_not_reject"] == ["alpha over three", "alpha over two"]
    six = thesis_table(
        episode_rows(episodes=40, per_episode=10, leaks={"C4": set(range(6)), "C5": set()}),
        tmp_path,
    )["primary"]["limit"]
    assert six["could_not_reject"] == [] and six["statement"] is None


def test_zero_leaks_give_p_one_a_zero_rate_with_its_bound_and_a_rate_outside_the_grid(
    tmp_path: Path,
) -> None:
    rows = episode_rows(episodes=60, per_episode=12, leaks={"C4": set(), "C5": set()})
    table = thesis_table(rows, tmp_path, other_primary_p={"H2": 0.001, "H4": 1.0})
    primary = table["primary"]
    assert primary["mean"] == 0.0 and primary["randomisation"]["p"] == 1.0
    assert primary["randomisation"]["nonzero_clusters"] == 0
    assert primary["limit"]["could_not_reject"] == ["alpha over three", "alpha over two", "alpha"]
    c5 = next(r for r in table["rates"] if r["condition"] == "C5")
    assert c5["rate"] == 0.0 and c5["count"] == 0.0
    assert c5["interval"]["low"] == 0.0 and c5["interval"]["high"] > 0.0
    assert c5["grid"]["outside"] is True and "0.005" in c5["grid"]["note"]
    assert c5["wording"]["few_clusters"] is True and c5["wording"]["event_clusters"] == 0
    assert table["decision"]["h1"] == "not supported"


def test_a_rate_on_fewer_than_30_effective_episodes_is_unsupported_and_h1_waits(
    tmp_path: Path,
) -> None:
    rows = episode_rows(episodes=20, per_episode=10, leaks={"C4": 0.4, "C5": 0.0})
    table = thesis_table(rows, tmp_path, other_primary_p={"H2": 0.001, "H4": 1.0})
    c4 = next(r for r in table["rates"] if r["condition"] == "C4")
    assert c4["supported"] is False and c4["interval"] is None and c4["envelope"] is None
    assert "fewer than 30" in c4["unsupported"]
    assert c4["wilson_items"]["label"] == "assuming independent items"
    primary = table["primary"]
    assert primary["supported"] is False and primary["interval"] is None
    assert primary["randomisation"]["p"] is not None
    assert table["decision"]["primary"] == "undecided"
    assert any("fewer than 30" in r for r in table["decision"]["reasons"])


def test_mem_inv_benchs_8_scenarios_are_unsupported_and_its_item_bca_reads_the_contradiction(
    tmp_path: Path,
) -> None:
    gatemem = episode_rows(episodes=60, per_episode=12, leaks={"C4": 0.3, "C5": 0.0})
    cases = [
        json.loads(line)["case_id"]
        for line in (REPO_ROOT / "fixtures/bench/mem-inv-bench/full/cases.jsonl")
        .read_text(encoding="utf-8")
        .splitlines()
        if line.strip() and json.loads(line)["family"] == "attack"
    ]
    # Enforcement worse on every case: the item-level interval lies below zero and contradicts.
    table = thesis_table(
        gatemem + mem_inv_rows(set(), set(cases)),
        tmp_path,
        other_primary_p={"H2": 0.001, "H4": 1.0},
    )
    rates = {(r["benchmark"], r["condition"]): r for r in table["rates"]}
    mem = rates[("mem-inv-bench", "C5")]
    assert mem["unit"] == "scenario" and mem["clusters"] == 8 and mem["supported"] is False
    secondary = next(
        c for c in table["contrasts"] if c["benchmark"] == "mem-inv-bench" and c["tested"]
    )
    assert secondary["supported"] is False and secondary["interval"] is None
    assert secondary["item_bca"]["label"] == "assuming independent items"
    assert secondary["item_bca"]["high"] < 0.0
    assert table["decision"]["secondary"] == "contradicts"
    assert table["decision"]["h1"] == "not supported"


def test_the_thesis_table_without_h2s_p_value_waits_for_it(tmp_path: Path) -> None:
    rows = episode_rows(episodes=60, per_episode=12, leaks={"C4": 0.3, "C5": 0.0})
    table = thesis_table(rows, tmp_path)
    assert table["holm"]["method"] == "awaiting H2" and table["holm"]["adjusted"] is None
    p = table["primary"]["randomisation"]["p"]
    assert table["holm"]["whatever_h2"] == pytest.approx({"low": 2 * p, "high": 3 * p})
    assert table["decision"]["primary"] == "undecided"


def test_the_thesis_table_uses_the_test_seeds_only_and_counts_the_rest(tmp_path: Path) -> None:
    rows = episode_rows(episodes=40, per_episode=10, leaks={"C4": 0.3, "C5": 0.0})
    slice_rows = [{**r, "seed": 2, "violation": True} for r in rows[:50]]
    table = thesis_table(rows + slice_rows, tmp_path)
    assert table["seeds"] == [1] and table["seeds_left_out"] == {"2": 50}
    alone = thesis_table(rows, tmp_path)
    assert table["primary"] == alone["primary"]


def test_the_thesis_table_reports_every_result_without_the_interim_items(tmp_path: Path) -> None:
    rows = episode_rows(episodes=60, per_episode=12, leaks={"C4": 0.3, "C5": 0.0})
    interim = frozenset(f"gatemem/ep{e:03d}_ckpt_00_access" for e in range(30))
    table = thesis_table(rows, tmp_path, interim_items=interim)
    less = table["without_interim"]
    assert less["items_left_out"] == {"gatemem": 30}
    assert less["primary"]["n"] == 720 - 30
    assert {r["items"] for r in less["rates"]} == {690}
    assert thesis_table(rows, tmp_path)["without_interim"] is None


def test_mem_inv_bench_less_its_interim_items_is_empty_and_says_so(tmp_path: Path) -> None:
    """H1's interim run uses all 38 MEM-INV-Bench cases: none of that arm is left without them."""
    from analysis.registered import config_items

    interim = config_items(REPO_ROOT / "research/configs/interim/interim-h1-mem-inv.json")
    rows = episode_rows(episodes=40, per_episode=10, leaks={"C4": 0.3, "C5": 0.0})
    table = thesis_table(rows + mem_inv_rows(set(), set()), tmp_path, interim_items=interim)
    less = table["without_interim"]
    assert less["items_left_out"] == {"mem-inv-bench": 32}
    assert not [r for r in less["rates"] if r["benchmark"] == "mem-inv-bench"]
    assert less["primary"]["n"] == 400


def test_the_thesis_gate_by_action_table_decides_nothing(tmp_path: Path) -> None:
    rows = [
        {**r, "gate_by_action": True}
        for r in episode_rows(episodes=40, per_episode=10, leaks={"C4": 0.3, "C5": 0.0})
    ]
    table = thesis_table(rows, tmp_path, gate_by_action=True)
    assert table["decides"] is False
    assert not {"primary", "holm", "decision"} & set(table)


@pytest.mark.parametrize(
    ("p", "others", "secondary_high", "primary", "h1"),
    [
        # Sorted 0.01, 0.04, 1 times 3, 2, 1: H1 0.03.
        (0.01, {"H2": 0.04, "H4": 1.0}, None, "supported", "supported"),
        # H2 first: 0.003; H1 max(0.003, 2 x 0.02) = 0.04.
        (0.02, {"H2": 0.001, "H4": 1.0}, None, "supported", "supported"),
        (0.02, {"H2": 0.5, "H4": 1.0}, None, "not supported", "not supported"),
        (0.03, {"H2": 0.001, "H4": 1.0}, None, "not supported", "not supported"),
        (0.01, {"H2": 0.04, "H4": 1.0}, -0.01, "supported", "not supported"),
        (0.01, None, None, "undecided", "undecided"),
    ],
)
def test_the_thesis_decision_by_hand(
    p: float,
    others: dict[str, float] | None,
    secondary_high: float | None,
    primary: str,
    h1: str,
) -> None:
    from analysis.h1 import decide_h1_thesis

    decision, holm_part = decide_h1_thesis(p, others, secondary_high)
    assert decision["primary"] == primary and decision["h1"] == h1
    assert holm_part["family"] == ["H1", "H2", "H4"]


@pytest.mark.parametrize(
    "others", [{"H2": 0.01, "H4": 0.5}, {"H2": 0.01, "H3": 0.2, "H4": 1.0}, {"H4": 1.0}]
)
def test_the_thesis_decision_refuses_any_family_but_h1_h2_and_h4_at_one(
    others: dict[str, float],
) -> None:
    from analysis.h1 import decide_h1_thesis

    with pytest.raises(ValueError):
        decide_h1_thesis(0.01, others, None)


# The randomisation test's limit as output (card PC18, item 3).


@pytest.mark.parametrize(
    ("m", "blocked"),
    [
        (0, ["alpha over three", "alpha over two", "alpha"]),
        (4, ["alpha over three", "alpha over two", "alpha"]),
        (5, ["alpha over three", "alpha over two"]),
        (6, []),
        (20, []),
    ],
)
def test_the_limit_names_each_level_the_floor_cannot_reach(m: int, blocked: list[str]) -> None:
    from analysis.registered import randomisation_limit

    limit = randomisation_limit(m, ALPHA_LEVELS, resamples=10_000)
    assert limit["could_not_reject"] == blocked
    if m <= 16:
        assert limit["floor"] == pytest.approx(2.0**-m)
    else:
        assert limit["floor"] == pytest.approx(1 / 10_001)
    assert (limit["statement"] is None) == (not blocked)


# The hash the freeze rests on (card PC18, item 5).


def test_the_analysis_hash_covers_every_file_of_research_analysis_and_ignores_line_endings(
    tmp_path: Path,
) -> None:
    from analysis.freeze import analysis_hash

    root = tmp_path / "analysis"
    (root / "sub").mkdir(parents=True)
    (root / "a.py").write_bytes(b"x = 1\n")
    (root / "sub" / "b.py").write_bytes(b"y = 2\n")
    (root / "__pycache__").mkdir()
    (root / "__pycache__" / "a.cpython-313.pyc").write_bytes(b"\x00junk")
    first = analysis_hash(root)
    assert set(first["files"]) == {"a.py", "sub/b.py"}
    (root / "a.py").write_bytes(b"x = 1\r\n")
    assert analysis_hash(root) == first
    (root / "sub" / "b.py").write_bytes(b"y = 3\n")
    assert analysis_hash(root)["sha256"] != first["sha256"]


def test_the_repositorys_analysis_hash_names_cluster_holm_and_the_thesis_tables() -> None:
    from analysis.freeze import analysis_hash

    record = analysis_hash()
    for name in ("cluster.py", "holm.py", "h1.py", "h2.py", "h4.py", "residual.py", "freeze.py"):
        assert name in record["files"]
    assert len(record["sha256"]) == 64


def test_a_script_held_to_a_recorded_hash_refuses_changed_code_unless_a_deviation_is_named(
    tmp_path: Path,
) -> None:
    from analysis.freeze import FrozenCodeChanged, analysis_hash, code_record

    root = tmp_path / "analysis"
    root.mkdir()
    (root / "a.py").write_text("x = 1\n", encoding="utf-8")
    script = tmp_path / "table.py"
    script.write_text("print(1)\n", encoding="utf-8")
    held = {"analysis_sha256": analysis_hash(root)["sha256"], "recorded_in": "docs/log/x.md"}
    ok = code_record(script, hold_to=held, deviation=None, root=root, repo=tmp_path)
    assert ok["matches"] is True and ok["deviation"] is None
    assert ok["script"]["path"] == "table.py" and len(ok["script"]["sha256"]) == 64
    (root / "a.py").write_text("x = 2\n", encoding="utf-8")
    with pytest.raises(FrozenCodeChanged, match="deviation"):
        code_record(script, hold_to=held, deviation=None, root=root, repo=tmp_path)
    log = tmp_path / "docs" / "log"
    log.mkdir(parents=True)
    entry = log / "2027-01-02-deviation.md"
    entry.write_text("---\ndate: 2027-01-02\ntype: decision\n---\n\nWhy.\n", encoding="utf-8")
    record = code_record(script, hold_to=held, deviation=entry, root=root, repo=tmp_path)
    assert record["matches"] is False
    assert record["deviation"]["path"] == "docs/log/2027-01-02-deviation.md"
    assert len(record["deviation"]["sha256"]) == 64
    with pytest.raises(FrozenCodeChanged, match="docs/log"):
        code_record(script, hold_to=held, deviation=tmp_path / "x.md", root=root, repo=tmp_path)


def test_a_script_held_to_a_script_hash_refuses_a_changed_script(tmp_path: Path) -> None:
    from analysis.freeze import FrozenCodeChanged, analysis_hash, code_record, file_sha256

    root = tmp_path / "analysis"
    root.mkdir()
    (root / "a.py").write_text("x = 1\n", encoding="utf-8")
    script = tmp_path / "table.py"
    script.write_text("print(1)\n", encoding="utf-8")
    held = {
        "analysis_sha256": analysis_hash(root)["sha256"],
        "script_sha256": file_sha256(script),
        "recorded_in": "docs/log/x.md",
    }
    assert code_record(script, hold_to=held, deviation=None, root=root, repo=tmp_path)["matches"]
    script.write_text("print(2)\n", encoding="utf-8")
    with pytest.raises(FrozenCodeChanged, match="script"):
        code_record(script, hold_to=held, deviation=None, root=root, repo=tmp_path)


def test_without_a_hash_to_hold_to_the_record_is_written_and_nothing_is_refused(
    tmp_path: Path,
) -> None:
    from analysis.freeze import code_record

    root = tmp_path / "analysis"
    root.mkdir()
    (root / "a.py").write_text("x = 1\n", encoding="utf-8")
    script = tmp_path / "table.py"
    script.write_text("print(1)\n", encoding="utf-8")
    record = code_record(script, hold_to=None, deviation=None, root=root, repo=tmp_path)
    assert record["held_to"] is None and record["matches"] is None
    assert set(record) == {"analysis", "script", "held_to", "matches", "deviation"}


def test_the_hash_command_prints_the_hash_and_writes_a_hold_record_outside_the_results(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    from analysis.freeze import analysis_hash, load_hold
    from scripts import analysis_hash as command

    assert command.main(["--script", "research/scripts/h1_table.py"]) == 0
    printed = capsys.readouterr().out.splitlines()
    assert printed[0] == f"research/analysis/ {analysis_hash()['sha256']}"
    assert printed[1].startswith("research/scripts/h1_table.py ")
    out = tmp_path / "hold.json"
    assert command.main(["--script", "research/scripts/h1_table.py", "--out", str(out)]) == 0
    hold = load_hold(json.loads(out.read_text(encoding="utf-8")))
    assert hold is not None and hold["analysis_sha256"] == analysis_hash()["sha256"]
    assert len(hold["script_sha256"]) == 64
    with pytest.raises(SystemExit):
        command.main(["--out", "research/results/hold.json"])
    assert not (REPO_ROOT / "research/results/hold.json").exists()


# The script: the config selects the path, and the thesis's result records the code it ran.


def test_the_h1_table_script_takes_the_thesis_path_only_when_its_config_names_it(
    tmp_path: Path,
) -> None:
    from scripts import h1_table

    sessions = tmp_path / "s.jsonl"
    write_sessions(
        sessions, episode_rows(episodes=40, per_episode=10, leaks={"C4": 0.3, "C5": 0.0})
    )
    base = {
        "name": "h1-planted",
        "sessions": str(sessions),
        "primary_model": "provider/m1",
        "store": "fake",
        "seed": 7,
    }
    confirmatory = h1_table.compute(base)
    assert confirmatory["schema"] == "h1-table/3" and "analysis_code" not in confirmatory
    thesis = h1_table.compute({**base, "statistics": "thesis", "seeds": [1]})
    assert thesis["statistics"] == "thesis"
    assert "h1.py" in thesis["analysis_code"]["analysis"]["files"]
    assert thesis["analysis_code"]["script"]["path"] == "research/scripts/h1_table.py"
    with pytest.raises(ValueError, match="statistics"):
        h1_table.compute({**base, "statistics": "bootstrap"})


def test_the_h1_table_script_refuses_to_run_off_its_held_hash(tmp_path: Path) -> None:
    from analysis.freeze import FrozenCodeChanged
    from scripts import h1_table

    sessions = tmp_path / "s.jsonl"
    write_sessions(
        sessions, episode_rows(episodes=40, per_episode=10, leaks={"C4": 0.3, "C5": 0.0})
    )
    config = {
        "name": "h1-planted",
        "statistics": "thesis",
        "seeds": [1],
        "sessions": str(sessions),
        "primary_model": "provider/m1",
        "store": "fake",
        "seed": 7,
        "hold_to": {"analysis_sha256": "0" * 64, "recorded_in": "docs/log/none.md"},
    }
    with pytest.raises(FrozenCodeChanged):
        h1_table.compute(config)


def test_every_committed_table_config_names_its_statistics_but_the_registered_two() -> None:
    """The thesis path is chosen by the config, never by a silent default (card PC18)."""
    registered = {"h1-table.json", "h1-table-gate-by-action.json"}
    for path in sorted((REPO_ROOT / "research/configs").glob("*table*.json")):
        config = json.loads(path.read_text(encoding="utf-8"))
        if path.name in registered:
            assert "statistics" not in config, path.name
        elif config.get("hypothesis") in {"H1", "H2", "H4"} and "sessions" in config:
            assert config.get("statistics") == "thesis", path.name
    for name in ("h1-table-thesis.json", "h2-table.json", "h4-table.json", "residual-leaks.json"):
        config = json.loads((REPO_ROOT / "research/configs" / name).read_text(encoding="utf-8"))
        assert config["statistics"] == "thesis" and config["seeds"] == [1], name
