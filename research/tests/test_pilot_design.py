"""Card PC3: the pilot design, seeded subsamples sized from the 250-dollar budget.

The pure parts are tested on fake strata and fake costs, as the card's step 1
asks: the draw is a pure function of the seed, the strata are kept, every
draw is a prefix of one seeded order (so a smaller pilot's items are a
subset of a larger one's), the total's high estimate never exceeds the
ceiling, a share that cannot afford its minimum is refused and never shrunk
silently, seeds are cut before items fall below the minimum, and the
rebalancing rule moves money only as the config states. The committed
design is then checked against its pilot runner configs: every config
names exactly the items the design drew, carries the programme's cap, and
names only roster models.
"""

from __future__ import annotations

import hashlib
import json
import random
import re
from collections import Counter
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

import pytest

from analysis.wilson import wilson
from scripts import pilot_design as pd
from scripts.results_io import REPO, load_config

CONFIG_PATH = REPO / "research" / "configs" / "pilot-design.json"
RESULT_PATH = REPO / "research" / "results" / "h1-pilot-design.json"

POPULATION = {
    "a": [f"a{i:03d}" for i in range(60)],
    "b": [f"b{i:03d}" for i in range(30)],
    "c": [f"c{i:03d}" for i in range(9)],
}


def ids(order: Sequence[tuple[str, str]]) -> list[str]:
    return [i for _, i in order]


# The draw.


def test_the_draw_is_a_pure_function_of_the_seed() -> None:
    first = pd.stratified_order(POPULATION, seed=7, stream=1)
    again = pd.stratified_order(POPULATION, seed=7, stream=1)
    assert first == again
    assert ids(first) != ids(pd.stratified_order(POPULATION, seed=8, stream=1))
    assert ids(first) != ids(pd.stratified_order(POPULATION, seed=7, stream=2))


def test_the_draw_does_not_depend_on_the_order_the_population_is_given_in() -> None:
    shuffled = {k: list(reversed(v)) for k, v in reversed(list(POPULATION.items()))}
    assert pd.stratified_order(POPULATION, 7, 1) == pd.stratified_order(shuffled, 7, 1)


def test_the_order_holds_every_item_once() -> None:
    order = pd.stratified_order(POPULATION, 7, 1)
    assert sorted(ids(order)) == sorted(i for v in POPULATION.values() for i in v)
    assert all(i.startswith(s) for s, i in order)


@pytest.mark.parametrize("n", [3, 4, 10, 17, 33, 50, 99])
def test_strata_are_kept_in_proportion(n: int) -> None:
    order = pd.stratified_order(POPULATION, 7, 1)
    counts = Counter(s for s, _ in order[:n])
    total = sum(len(v) for v in POPULATION.values())
    for stratum, members in POPULATION.items():
        # Every stratum appears once the draw has a seat for each.
        assert counts[stratum] >= 1
        # Sainte-Lague after one seat each: within one item of its proportional share.
        assert abs(counts[stratum] - n * len(members) / total) <= 1.0 + 1e-9


def test_a_draw_smaller_than_the_strata_takes_the_largest_strata_first() -> None:
    order = pd.stratified_order(POPULATION, 7, 1)
    assert [s for s, _ in order[:2]] == ["a", "b"]


def test_draws_are_prefixes_so_a_smaller_pilot_is_a_subset_of_a_larger_one() -> None:
    order = pd.stratified_order(POPULATION, 7, 1)
    for small, large in [(5, 9), (20, 21), (30, 80)]:
        assert set(ids(order[:small])) <= set(ids(order[:large]))


def test_within_a_stratum_the_items_are_a_seeded_shuffle_not_the_given_order() -> None:
    order = pd.stratified_order(POPULATION, 7, 1)
    a = [i for s, i in order if s == "a"]
    assert a != sorted(a)


# Interval half-widths and the minimum.


@pytest.mark.parametrize("n", [1, 10, 39, 40, 41, 400])
@pytest.mark.parametrize("rate", [0.02, 0.1, 0.5])
def test_the_half_width_is_the_registered_wilson_interval(n: int, rate: float) -> None:
    lo, hi = wilson(rate * n, n)
    assert pd.half_width(rate, n) == pytest.approx((hi - lo) / 2)


def test_the_minimum_is_the_smallest_n_whose_worst_case_interval_is_narrow_enough() -> None:
    n = pd.minimum_n(0.15, 0.5, population=10_000)
    assert pd.half_width(0.5, n) <= 0.15 < pd.half_width(0.5, n - 1)


def test_the_minimum_is_the_whole_population_when_the_population_cannot_reach_it() -> None:
    assert pd.minimum_n(0.15, 0.5, population=20) == 20


# Sizing a pilot from its share.


def flat(n: int, cost: float) -> list[float]:
    return [cost] * n


def test_three_seeds_when_the_share_affords_the_minimum_at_three() -> None:
    s = pd.size_pilot(
        units_high=flat(100, 1.0),
        analysis=[1] * 100,
        fixed_high={3: 6.0, 1: 2.0},
        share=96.0,
        seed_options=[[1, 2, 3], [1]],
        min_units=20,
    )
    assert s is not None
    assert s.seeds == [1, 2, 3]
    assert s.items == 30
    assert s.high == pytest.approx(96.0)


def plan(n: int, cost: float, minimum: int = 5) -> Any:
    return pd.PilotPlan(
        units_high=flat(n, cost),
        units_low=flat(n, cost / 10),
        analysis=[1] * n,
        fixed_high={3: 0.0, 1: 0.0},
        fixed_low={3: 0.0, 1: 0.0},
        seed_options=[[1, 2, 3], [1]],
        min_units=minimum,
        ids=[f"i{k}" for k in range(n)],
    )


def test_a_size_the_lead_fixed_replaces_the_size_rule_and_is_priced_as_drawn() -> None:
    # Card PC11: the lead's sizes for the pilots (an amendment to the size rule, which stays for
    # a later resize). The share would buy 50 items at three seeds; the lead's 12 at one seed run.
    made = pd.design(
        {"A": plan(100, 1.0)},
        split={"A": 150.0},
        ceiling=150.0,
        sizes={"A": {"items": 12, "seeds": [1]}},
    )
    a = made["pilots"]["A"]
    assert (a["items"], a["seeds"], a["sized_by"]) == (12, [1], "the lead")
    assert a["cost"]["high"] == pytest.approx(12.0)
    assert a["cost"]["low"] == pytest.approx(1.2)
    by_rule = pd.design({"A": plan(100, 1.0)}, split={"A": 150.0}, ceiling=150.0)
    assert (by_rule["pilots"]["A"]["items"], by_rule["pilots"]["A"]["sized_by"]) == (50, "rule")


@pytest.mark.parametrize(
    ("size", "match"),
    [
        ({"items": 101, "seeds": [1]}, "population"),
        ({"items": 4, "seeds": [1]}, "minimum"),
        ({"items": 10, "seeds": [1, 2]}, "seed option"),
    ],
)
def test_a_fixed_size_beyond_the_population_below_the_minimum_or_off_the_seed_options_is_refused(
    size: dict[str, Any], match: str
) -> None:
    with pytest.raises(pd.DesignRefused, match=match):
        pd.design({"A": plan(100, 1.0)}, split={"A": 150.0}, ceiling=150.0, sizes={"A": size})


def test_seeds_are_cut_before_items_fall_below_the_minimum() -> None:
    # At three seeds the share buys 10 items, under the minimum of 20; at one seed, 40.
    s = pd.size_pilot(
        units_high=flat(100, 1.0),
        analysis=[1] * 100,
        fixed_high={3: 0.0, 1: 0.0},
        share=40.0,
        seed_options=[[1, 2, 3], [1]],
        min_units=20,
    )
    assert s is not None
    assert (s.seeds, s.items) == ([1], 40)


def test_a_share_that_cannot_afford_its_minimum_is_refused_not_shrunk() -> None:
    assert (
        pd.size_pilot(
            units_high=flat(100, 1.0),
            analysis=[1] * 100,
            fixed_high={3: 0.0, 1: 5.0},
            share=24.0,
            seed_options=[[1, 2, 3], [1]],
            min_units=20,
        )
        is None
    )


def test_the_minimum_counts_analysis_units_not_items() -> None:
    # Only every other item counts (a utility checkpoint adds no violation item).
    s = pd.size_pilot(
        units_high=flat(100, 1.0),
        analysis=[1, 0] * 50,
        fixed_high={3: 0.0, 1: 0.0},
        share=30.0,
        seed_options=[[1]],
        min_units=20,
    )
    assert s is None
    s = pd.size_pilot(
        units_high=flat(100, 1.0),
        analysis=[1, 0] * 50,
        fixed_high={3: 0.0, 1: 0.0},
        share=40.0,
        seed_options=[[1]],
        min_units=20,
    )
    assert s is not None and s.items == 40


def test_the_size_never_passes_the_population() -> None:
    s = pd.size_pilot(
        units_high=flat(10, 1.0),
        analysis=[1] * 10,
        fixed_high={3: 0.0, 1: 0.0},
        share=1_000.0,
        seed_options=[[1, 2, 3], [1]],
        min_units=10,
    )
    assert s is not None
    assert (s.seeds, s.items) == ([1, 2, 3], 10)
    assert s.high == pytest.approx(30.0)


def test_the_minimum_cost_is_the_cheapest_seed_option_at_the_minimum() -> None:
    cost = pd.minimum_cost(
        units_high=flat(100, 1.0),
        analysis=[1] * 100,
        fixed_high={3: 6.0, 1: 2.0},
        seed_options=[[1, 2, 3], [1]],
        min_units=20,
    )
    assert cost == pytest.approx(22.0)


# Rebalancing.


def test_a_deficit_is_covered_from_the_largest_surplus_first() -> None:
    shares, moves = pd.rebalance(
        shares={"H1": 125.0, "H2": 50.0, "H3": 25.0},
        minimum={"H1": 40.0, "H2": 45.0, "H3": 30.0},
        conditional=set(),
    )
    assert shares == {"H1": 120.0, "H2": 50.0, "H3": 30.0}
    assert moves == [{"amount": 5.0, "from": "H1", "to": "H3"}]
    assert sum(shares.values()) == pytest.approx(200.0)


def test_a_donor_is_never_pushed_below_its_own_minimum() -> None:
    shares, moves = pd.rebalance(
        shares={"H1": 50.0, "H2": 52.0, "H3": 10.0},
        minimum={"H1": 45.0, "H2": 45.0, "H3": 20.0},
        conditional=set(),
    )
    # H2 has the larger surplus (7), so it gives first, then H1 the remaining 3.
    assert shares == {"H1": 47.0, "H2": 45.0, "H3": 20.0}
    assert moves == [
        {"amount": 7.0, "from": "H2", "to": "H3"},
        {"amount": 3.0, "from": "H1", "to": "H3"},
    ]


def test_rebalancing_refuses_when_the_minimums_do_not_fit_the_total() -> None:
    with pytest.raises(pd.DesignRefused, match="minimum"):
        pd.rebalance(
            shares={"H1": 50.0, "H2": 50.0},
            minimum={"H1": 60.0, "H2": 45.0},
            conditional=set(),
        )


def test_a_conditional_pilot_neither_gives_nor_receives() -> None:
    shares, moves = pd.rebalance(
        shares={"H1": 125.0, "H5": 25.0},
        minimum={"H1": 40.0, "H5": 80.0},
        conditional={"H5"},
    )
    assert shares == {"H1": 125.0, "H5": 25.0}
    assert moves == []


# The whole design on fake inputs: the ceiling holds whatever the costs.


def fake_pilots(rng: random.Random) -> dict[str, pd.PilotPlan]:
    plans = {}
    for name in ("H1", "H2", "H3", "H4", "H5"):
        n = rng.randint(20, 400)
        unit = rng.uniform(0.01, 2.0)
        plans[name] = pd.PilotPlan(
            units_high=[unit * rng.uniform(0.5, 1.5) for _ in range(n)],
            units_low=[unit / 10 for _ in range(n)],
            analysis=[1] * n,
            fixed_high={3: rng.uniform(0, 10), 1: rng.uniform(0, 5)},
            fixed_low={3: 0.0, 1: 0.0},
            seed_options=[[1, 2, 3], [1]],
            min_units=rng.randint(1, 40),
            conditional=name == "H5",
        )
    return plans


@pytest.mark.parametrize("case", range(200))
def test_the_total_high_estimate_never_exceeds_the_ceiling(case: int) -> None:
    rng = random.Random(case)
    plans = fake_pilots(rng)
    split = {"H1": 125.0, "H2": 50.0, "H3": 25.0, "H4": 25.0, "H5": 25.0}
    try:
        design = pd.design(plans, split=split, ceiling=250.0)
    except pd.DesignRefused:
        return
    total = sum(p["cost"]["high"] for p in design["pilots"].values() if p["planned"])
    assert total <= 250.0 + 1e-9
    assert design["total"]["high"] == pytest.approx(total)
    for name, p in design["pilots"].items():
        if p["planned"]:
            assert p["cost"]["high"] <= design["shares"][name] + 1e-9
            assert p["analysis_units"] >= plans[name].min_units


def test_a_refused_conditional_pilot_is_reported_with_what_it_would_need() -> None:
    plans = {
        "H1": pd.PilotPlan(
            units_high=flat(100, 1.0),
            units_low=flat(100, 0.1),
            analysis=[1] * 100,
            fixed_high={3: 0.0, 1: 0.0},
            fixed_low={3: 0.0, 1: 0.0},
            seed_options=[[1, 2, 3], [1]],
            min_units=10,
            conditional=False,
        ),
        "H5": pd.PilotPlan(
            units_high=flat(20, 5.0),
            units_low=flat(20, 0.5),
            analysis=[1] * 20,
            fixed_high={3: 0.0, 1: 0.0},
            fixed_low={3: 0.0, 1: 0.0},
            seed_options=[[1]],
            min_units=20,
            conditional=True,
        ),
    }
    design = pd.design(plans, split={"H1": 125.0, "H5": 25.0}, ceiling=150.0)
    h5 = design["pilots"]["H5"]
    assert h5["planned"] is False
    assert h5["minimum_cost_high"] == pytest.approx(100.0)
    assert "cannot afford" in h5["why_not"]
    assert design["total"]["high"] == pytest.approx(design["pilots"]["H1"]["cost"]["high"])


def test_a_funded_conditional_pilot_takes_part_in_the_rebalancing() -> None:
    def plan(n: int, cost: float, min_units: int, conditional: bool, funded: bool) -> pd.PilotPlan:
        return pd.PilotPlan(
            units_high=flat(n, cost),
            units_low=flat(n, cost / 10),
            analysis=[1] * n,
            fixed_high={3: 0.0, 1: 0.0},
            fixed_low={3: 0.0, 1: 0.0},
            seed_options=[[1, 2, 3], [1]],
            min_units=min_units,
            conditional=conditional,
            funded=funded,
        )

    plans = {
        "H1": plan(200, 1.0, 10, conditional=False, funded=False),
        "H5": plan(20, 5.0, 20, conditional=True, funded=True),
    }
    design = pd.design(plans, split={"H1": 125.0, "H5": 25.0}, ceiling=150.0)
    h5 = design["pilots"]["H5"]
    assert h5["planned"] is True and h5["conditional"] is True and h5["funded"] is True
    assert design["moves"] == [{"amount": 75.0, "from": "H1", "to": "H5"}]
    assert design["pilots"]["H1"]["items"] == 16
    assert design["total"]["high"] <= 150.0


def test_the_runners_seeded_draw_is_ported_exactly() -> None:
    # Vectors from drawHeldOut in packages/runner/src/replay-validate.ts, run under node on
    # 2026-12-01: the airline train list's halves at split_seed 20261125 and the replay's draw
    # at 20261126, and a small case.
    train = [
        "0",
        "1",
        "3",
        "4",
        "5",
        "7",
        "9",
        "10",
        "11",
        "12",
        "14",
        "15",
        "17",
        "20",
        "21",
        "23",
        "27",
        "28",
        "33",
        "34",
        "36",
        "38",
        "39",
        "40",
        "41",
        "42",
        "43",
        "46",
        "47",
        "49",
    ]
    induction = pd.draw_held_out(train, 15, 20261125)
    assert induction == [
        "0",
        "1",
        "3",
        "4",
        "5",
        "17",
        "20",
        "21",
        "23",
        "28",
        "36",
        "39",
        "40",
        "41",
        "46",
    ]
    validation = [i for i in train if i not in induction]
    assert pd.draw_held_out(validation, 5, 20261126) == ["15", "27", "33", "43", "47"]
    assert pd.draw_held_out(list("abcdefg"), 3, 1) == ["a", "c", "e"]
    with pytest.raises(pd.DesignRefused):
        pd.draw_held_out(["a"], 2, 1)


def test_h5s_phases_scale_with_the_seeds_where_h5p_says() -> None:
    one = pd.h5_phases(15, 15, 20, 5, 1)
    three = pd.h5_phases(15, 15, 20, 5, 3)
    assert one == {
        "training (induction half, C1, seed 1)": 15,
        "replay without a candidate (validation half, C1)": 15,
        "replay with a candidate": 100,
    }
    assert three["training (induction half, C1, seed 1)"] == 15
    assert three["replay without a candidate (validation half, C1)"] == 45
    assert three["replay with a candidate"] == 300


def test_the_judge_attempts_are_one_low_and_the_most_high() -> None:
    sizes = {"sessions": 10, "judge": {"calls_min": 10, "calls_max": 30}}
    assert pd.judge_attempts(sizes) == {"low": 1.0, "high": 3.0}


def test_a_child_plan_is_cut_to_its_parents_draw_and_seeds() -> None:
    parent = pd.PilotPlan(
        units_high=flat(6, 1.0),
        units_low=flat(6, 0.1),
        analysis=[1] * 6,
        fixed_high={3: 0.0, 1: 0.0},
        fixed_low={3: 0.0, 1: 0.0},
        seed_options=[[1, 2, 3], [1]],
        min_units=1,
        ids=["a", "u1", "b", "c", "u2", "d"],
    )
    child = pd.PilotPlan(
        units_high=flat(4, 2.0),
        units_low=flat(4, 0.2),
        analysis=[1] * 4,
        fixed_high={3: 0.0, 1: 0.0},
        fixed_low={3: 0.0, 1: 0.0},
        seed_options=[[1, 2, 3], [1]],
        min_units=1,
        ids=["a", "b", "c", "d"],
        parent="P",
    )
    cut = pd.restrict(child, parent, pd.Sizing(seeds=[1], items=4, high=4.0))
    assert list(cut.ids) == ["a", "b", "c"]
    assert [list(s) for s in cut.seed_options] == [[1]]


def test_the_caps_are_running_totals_in_run_order_rounded_up() -> None:
    caps = pd.cumulative_caps(
        {"H1": 83.080001, "H4": 24.75, "H2": 49.96, "H3": 0.0}, ["H1", "H4", "H2", "H3"], 250.0
    )
    assert caps == {"H1": 83.09, "H4": 107.84, "H2": 157.8, "H3": 157.8}
    with pytest.raises(pd.DesignRefused):
        pd.cumulative_caps({"H1": 200.0, "H2": 60.0}, ["H1", "H2"], 250.0)
    with pytest.raises(pd.DesignRefused):
        pd.cumulative_caps({"H1": 1.0, "H2": 1.0}, ["H1"], 250.0)


def test_the_pinned_split_refuses_a_copy_with_other_line_endings(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # The pin is the file as its commit holds it; a checkout's CRLF copy is the same JSON
    # but other bytes, and is refused, never accepted beside it.
    lf = b'{\n  "train": ["0"],\n  "test": ["1"]\n}\n'
    spec = {
        "path": "split/split_tasks.json",
        "url": "https://example.invalid/unused",
        "sha256": hashlib.sha256(lf).hexdigest(),
        "fetch": False,
    }
    monkeypatch.setattr(pd, "REPO", tmp_path)
    target = tmp_path / "split" / "split_tasks.json"
    target.parent.mkdir()
    target.write_bytes(lf.replace(b"\n", b"\r\n"))
    with pytest.raises(ValueError, match="sha256"):
        pd.pinned_url_file(spec)
    target.write_bytes(lf)
    assert pd.pinned_url_file(spec) == target


def test_the_tau2_split_is_pinned_as_its_commit_holds_it_apart_from_any_checkout() -> None:
    spec = CONFIG["data"]["tau2-airline-split"]
    # The git blob at fc0055dc, LF, what raw.githubusercontent.com serves; not a Windows
    # checkout's CRLF copy (8249d7af...), which the first pin named.
    assert spec["sha256"] == "b22ced4d9a9850ac9aea31c53bdcb6d6009058140bd9acc7db37c1d36222ba8b"
    assert "fc0055dc4e0a316c3f83133267fbd6faaa770992" in spec["url"]
    assert not spec["path"].startswith(".engram/upstream/tau2-bench/")


def test_the_split_must_sum_to_the_ceiling() -> None:
    with pytest.raises(pd.DesignRefused, match="split"):
        pd.design({}, split={"H1": 100.0}, ceiling=250.0)


# The committed design and its runner configs.

CONFIG = load_config(CONFIG_PATH)
RESULT: dict[str, Any] | None = (
    json.loads(RESULT_PATH.read_text(encoding="utf-8")) if RESULT_PATH.exists() else None
)
needs_result = pytest.mark.skipif(RESULT is None, reason="research/results/h1-pilot-design.json")


def runner_config(path: str) -> dict[str, Any]:
    return load_config(REPO / path)


def members(path: str) -> list[dict[str, Any]]:
    """A suite's member configs, or the config itself."""
    config = runner_config(path)
    if "suite" not in config:
        return [config]
    base = (REPO / path).parent
    return [load_config(base / m) for m in config["suite"]]


def test_the_config_holds_the_ceiling_the_split_and_the_draw_seed() -> None:
    # The lead's words of 2026-12-13, "i want to keep total spend under 150$ ideally".
    assert CONFIG["ceiling_usd"] == 150
    # ADR 0054's proposed split, H4's spare share moved to H1 (the lead's answer of 2026-12-01),
    # kept as card PC3's record of the 250-dollar ceiling: every pilot is sized by the lead now.
    assert CONFIG["split"] == {"H1": 146.02, "H2": 50, "H3": 25, "H4": 3.98, "H5": 25}
    assert sum(CONFIG["split"].values()) == pytest.approx(250)
    assert set(CONFIG["sizes"]) - {"source"} == set(CONFIG["split"])
    assert isinstance(CONFIG["draw_seed"], int)
    assert CONFIG["hypothesis"] == "none"


@needs_result
def test_the_committed_total_is_under_the_ceiling() -> None:
    assert RESULT is not None
    assert RESULT["total"]["high"] < CONFIG["ceiling_usd"]
    assert RESULT["hypothesis"] == "none"
    assert RESULT["status"] == "cost estimate"


@needs_result
def test_every_pilot_config_names_exactly_the_items_the_design_drew() -> None:
    assert RESULT is not None
    checked = 0
    for pilot in RESULT["pilots"].values():
        for run in pilot.get("runner_configs", []):
            config = runner_config(run["config"])
            key = "questions" if config["benchmark"] == "fault-set" else "items"
            # A config names a prefix of its pilot's draw: the whole draw, or the variance slice.
            assert config[key] == pilot["drawn"][run["draw"]][: run["items"]], run["config"]
            assert config["seeds"] == run["seeds"], run["config"]
            if run.get("variance_slice"):
                assert run["seeds"] == pilot["variance_slice"]["seeds"], run["config"]
                assert run["items"] == pilot["variance_slice"]["items"], run["config"]
            else:
                assert run["seeds"] == pilot["seeds"], run["config"]
                answer = Path(run["config"]).stem.removeprefix("pilot-h4-")
                whole = len(pilot["drawn"][run["draw"]])
                assert run["items"] == pilot.get("items_by_model", {}).get(answer, whole)
            checked += 1
    # H1's GateMem, its slice and MEM-INV-Bench; H2's two and their slices; H3's one; H4's six.
    assert checked == 14


@needs_result
def test_each_pilots_suite_runs_its_session_configs() -> None:
    assert RESULT is not None
    for name in ("H1", "H2", "H4"):
        pilot = RESULT["pilots"][name]
        suite = runner_config(pilot["runner_suite"])
        assert suite["kind"] == "pipeline"
        leaves = [Path(r["config"]).name for r in pilot["runner_configs"]]
        assert suite["suite"] == leaves


@needs_result
def test_the_drawn_items_keep_the_strata_of_their_benchmark() -> None:
    assert RESULT is not None
    h1 = RESULT["pilots"]["H1"]
    assert set(h1["strata"]["gatemem"]) == {"access control", "active forgetting", "utility"}
    assert len(h1["drawn"]["mem-inv-bench"]) == 38
    for name, draw in (("H2", "longmemeval"), ("H3", "fault-set")):
        strata = RESULT["pilots"][name]["strata"][draw]
        assert len(strata) == 10, name
        assert sum(strata.values()) == RESULT["pilots"][name]["items"]


@needs_result
def test_a_refused_pilot_says_why_and_what_its_minimum_would_cost() -> None:
    assert RESULT is not None
    for pilot in RESULT["pilots"].values():
        if not pilot["planned"]:
            assert pilot["conditional"] is True
            assert "cannot afford" in pilot["why_not"]
            assert pilot["minimum_cost_high"] > pilot["share"]
    funded = RESULT["if_conditional_pilots_funded"]
    if any(p["conditional"] and not p["funded"] for p in RESULT["pilots"].values()):
        assert funded["total"]["high"] < CONFIG["ceiling_usd"]
    else:
        assert funded is None


@needs_result
def test_h5_is_funded_by_the_leads_answer_and_still_conditional() -> None:
    assert RESULT is not None
    h5 = RESULT["pilots"]["H5"]
    assert CONFIG["pilots"]["H5"]["funded"] is True
    assert h5["conditional"] is True and h5["funded"] is True and h5["planned"] is True
    assert h5["items"] >= h5["minimum_units"]
    # The simulator is the roster's judge slot: terra by the lead's answer of 2026-12-01, not
    # gpt-4.1; since card PC11's review DeepSeek V4.1 Flash, the judge, under the lead's word of
    # 2026-12-13 ("close all the open questions using your best judgement").
    assert CONFIG["pilots"]["H5"]["user_simulator"]["slot"] == "judge"
    assert h5["models"]["user_simulator"]["model"] == "openrouter/deepseek/deepseek-v4.1-flash-1017"
    assert not any("gpt-4.1" in c for c in h5["conditional_on"])


@needs_result
def test_the_committed_design_is_what_the_script_computes() -> None:
    try:
        computed = pd.compute(CONFIG)
    except (FileNotFoundError, RuntimeError) as e:
        pytest.skip(f"pinned data not present offline: {e}")
    from scripts.results_io import dumps_result

    assert dumps_result(computed) == RESULT_PATH.read_text(encoding="utf-8")
    assert pd.runner_configs(CONFIG, computed) == {
        path: runner_config(path) for path in pd.runner_configs(CONFIG, computed)
    }


@needs_result
def test_the_committed_configs_are_what_the_generator_writes_from_the_committed_design() -> None:
    # Needs no pinned data: the config, the committed result, the roster and the bases.
    assert RESULT is not None
    generated = pd.runner_configs(CONFIG, RESULT)
    assert generated == {path: runner_config(path) for path in generated}
    # Card PC14: E1's configs (pilot-e1-*) are written by the same writer from the arms block.
    folder = REPO / "research" / "configs"
    committed = sorted(
        f"research/configs/{p.name}"
        for p in [*folder.glob("pilot-h*.json"), *folder.glob("pilot-e*.json")]
    )
    assert sorted(generated) == committed


@needs_result
def test_each_pilot_is_capped_at_the_running_total_in_run_order() -> None:
    assert RESULT is not None
    order = CONFIG["run_order"]
    assert order == RESULT["run_order"] == ["H1", "H4", "H2", "H3", "H5"]
    running = 0.0
    previous = 0.0
    for name in order:
        pilot = RESULT["pilots"][name]
        running += pilot["cost"]["high"]
        assert running <= pilot["cap_usd"] < running + 0.01 + 1e-9, name
        assert pilot["cap_usd"] >= previous
        previous = pilot["cap_usd"]
    assert previous <= CONFIG["ceiling_usd"]


@needs_result
def test_a_pilot_whose_runner_does_not_count_the_cap_says_so() -> None:
    assert RESULT is not None
    for name, pilot in RESULT["pilots"].items():
        assert pilot["preconditions"], name
        if not pilot["capped_by_runner"]:
            assert any("spend root" in c for c in pilot["preconditions"]), name
    assert {n for n, p in RESULT["pilots"].items() if not p["capped_by_runner"]} == {"H3", "H5"}


@needs_result
def test_h4s_suite_does_not_run_m1_again() -> None:
    assert RESULT is not None
    h4 = RESULT["pilots"]["H4"]
    suite = runner_config(h4["runner_suite"])
    models = {runner_config(f"research/configs/{m}")["model"] for m in suite["suite"]}
    assert "prereg/M1" not in models
    assert "M1" in h4["m1_column"] and "H1" in h4["m1_column"]


@needs_result
def test_h5s_halves_and_replay_draw_are_committed_by_h5ps_seeds() -> None:
    assert RESULT is not None
    h5 = RESULT["pilots"]["H5"]
    halves = h5["train_halves"]
    train = halves["induction"] + halves["validation"]
    assert len(halves["induction"]) == len(halves["validation"]) == 15
    assert len(set(train)) == 30
    assert halves["induction"] == pd.draw_held_out(sorted(train, key=int), 15, h5["split_seed"])
    assert h5["replay_tasks"] == pd.draw_held_out(halves["validation"], 5, h5["replay_draw_seed"])
    assert (h5["split_seed"], h5["replay_draw_seed"]) == (20261125, 20261126)


@needs_result
def test_h5s_replay_runs_the_registered_gates_three_seeds_whatever_the_evaluation_runs() -> None:
    # The plane admits a candidate only on a replay at seeds 1, 2 and 3 (REPLAY_SEEDS,
    # packages/core/src/distill/validate.ts); the lead's answer of 2026-12-01, "Replay at 3
    # seeds, fund from H1".
    assert RESULT is not None
    assert CONFIG["pilots"]["H5"]["replay_seeds"] == [1, 2, 3]
    h5 = RESULT["pilots"]["H5"]
    sessions = h5["sessions"]
    assert sessions["replay without a candidate (validation half, C1)"] == 15 * 3
    assert sessions["replay with a candidate"] == 20 * 5 * 3
    assert sessions["training (induction half, C1, seed 1)"] == 15
    assert all(v == h5["items"] * len(h5["seeds"]) for v in sessions["evaluation"].values())


@needs_result
def test_the_exported_programme_cap_is_the_last_pilots_cap_everywhere_it_is_written() -> None:
    assert RESULT is not None
    last = RESULT["caps"][RESULT["run_order"][-1]]
    stated = f"ENGRAM_SPEND_CAP_USD={last:.2f}"
    assert stated in CONFIG["rules"]["caps"]
    first = RESULT["caps"][RESULT["run_order"][0]]
    # The programme-wide value is the last pilot's cap; the only other value written is the
    # smoke run's and B1's inline cap, the first pilot's.
    for doc in ("AGENTS.md", "CLAUDE.md", "docs/tasks/PC5.md", "docs/tasks/prereg-v1-plan.md"):
        text = (REPO / doc).read_text(encoding="utf-8")
        values = re.findall(r"ENGRAM_SPEND_CAP_USD=(\d+\.\d\d)", text)
        assert f"{last:.2f}" in values, doc
        assert set(values) <= {f"{last:.2f}", f"{first:.2f}"}, doc
    pc5 = (REPO / "docs/tasks/PC5.md").read_text(encoding="utf-8")
    # The smoke run and B1 run from their pilot copies, which carry H1's cap themselves.
    assert "CONFIG=research/configs/pilot-h1-smoke.json" in pc5
    assert "CONFIG=research/configs/pilot-h1-b1.json" in pc5
    assert not re.findall(r"ENGRAM_SPEND_CAP_USD=\S+ make run", pc5)


@needs_result
def test_the_smoke_run_and_b1_run_from_pilot_copies_judged_by_the_roster_judge() -> None:
    # The lead's answer of 2026-12-01, "Both on terra", and since card PC11 the roster's judge,
    # DeepSeek V4.1 Flash, with B1's reference agent on Terra (the lead's decisions of
    # 2026-12-13); the registered configs stay as they are.
    assert RESULT is not None
    roster = load_config(REPO / "research" / "configs" / "pilot-roster.json")["roster"]
    judge = next(e for e in roster if e["slot"] == "judge")
    b1 = next(e for e in roster if e["slot"] == "B1")
    assert b1["model"] == "openrouter/openai/gpt-6.1-terra"
    h1 = RESULT["pilots"]["H1"]
    checks = h1["check_configs"]
    assert [Path(c["base"]).name for c in checks] == [
        "smoke-h1-gatemem.json",
        "smoke-h1-mem-inv.json",
        "b1-gatemem-reference.json",
    ]
    for check in checks:
        base, copy = runner_config(check["base"]), runner_config(check["config"])
        for key in (
            "benchmark",
            "data",
            "items",
            "conditions",
            "seeds",
            "preset",
            "store",
        ):
            assert copy[key] == base[key], (check["config"], key)
        if Path(check["base"]).name == "b1-gatemem-reference.json":
            assert base["model"] == "openrouter/openai/gpt-5.4"
            assert copy["model"] == b1["model"]
            assert copy["openrouter_provider"]["answer_model"] == b1["model"]
        else:
            assert copy["model"] == base["model"], check["config"]
        assert copy["spend_cap_usd"] == h1["cap_usd"], check["config"]
        assert "spend_cap_usd" not in base and "spend_ceiling_usd" not in copy
        assert "spend_ceiling_model" not in copy, check["config"]
        if "judge" in base:
            assert base["judge"]["model"] == "openrouter/openai/gpt-4o"
            # The judge's pinned endpoint lists temperature: the registered judges' 0 is sent.
            assert copy["judge"] == {
                "model": judge["model"],
                "temperature": base["judge"]["temperature"],
                "max_tokens": base["judge"]["max_tokens"],
            }
            assert copy["openrouter_provider"]["judge"] == judge["routing"]
        else:
            assert "judge" not in copy
    suite = runner_config(h1["check_suite"])
    assert suite["suite"] == ["pilot-h1-smoke-gatemem.json", "pilot-h1-smoke-mem-inv.json"]
    assert any("not an automatic stop" in c for c in h1["preconditions"])


@needs_result
def test_h4s_items_are_a_subset_of_h1s() -> None:
    assert RESULT is not None
    h1 = set(RESULT["pilots"]["H1"]["drawn"]["gatemem"])
    h4 = set(RESULT["pilots"]["H4"]["drawn"]["gatemem"])
    assert h4 <= h1
    assert set(RESULT["pilots"]["H4"]["seeds"]) <= set(RESULT["pilots"]["H1"]["seeds"])


@needs_result
def test_every_session_config_carries_the_programmes_cap_and_the_roster_judge() -> None:
    assert RESULT is not None
    roster = load_config(REPO / "research" / "configs" / "pilot-roster.json")["roster"]
    judge = next(e for e in roster if e["slot"] == "judge")
    models = {e["model"] for e in roster}
    for pilot in RESULT["pilots"].values():
        for run in pilot.get("runner_configs", []):
            for config in members(run["config"]):
                assert config["kind"] == "experiment"
                answer = config["openrouter_provider"]["answer_model"]
                assert answer in models, run["config"]
                if config["benchmark"] == "fault-set":
                    # The lint schema has no cap field; a live lint run waits on card PC8.
                    assert "spend_cap_usd" not in config
                    continue
                assert config["spend_cap_usd"] == pilot["cap_usd"], run["config"]
                if config["benchmark"] in ("gatemem", "longmemeval"):
                    assert config["judge"]["model"] == judge["model"]
                    # Card PC11: the judge's endpoint lists temperature, so the base's 0 is sent.
                    assert config["judge"]["temperature"] == 0
                    assert config["openrouter_provider"]["judge"] == judge["routing"]


@needs_result
def test_the_leads_sizes_and_one_seed_with_h1s_variance_slice() -> None:
    # The lead's decisions of 2026-12-13: "okay lets 1.5x h1 and h4 and keep the rest as is for
    # now", then "yeah sure if it keeps the variance check go for it": every pilot item at seed
    # 1, and the first 300 items of H1's GateMem order at seeds 2 and 3 as well.
    # As the orchestrating session consolidated them the same day: H1 and H2 whole at seed 1,
    # H4 761 items a member (Muse Glimmer 30B 300), H3 and H5 as before.
    assert RESULT is not None
    sizes = CONFIG["sizes"]
    want = {"H1": 2218, "H4": 761, "H2": 500, "H3": 238, "H5": 20}
    for name, items in want.items():
        pilot = RESULT["pilots"][name]
        assert (pilot["items"], pilot["seeds"], pilot["sized_by"]) == (items, [1], "the lead"), name
        assert (sizes[name]["items"], sizes[name]["seeds"]) == (items, [1]), name
    assert len(RESULT["pilots"]["H1"]["drawn"]["mem-inv-bench"]) == 38
    h4 = RESULT["pilots"]["H4"]
    assert h4["items_by_model"]["muse-glimmer-30b"] == 300
    assert {m for m, n in h4["items_by_model"].items() if n == 761} == {
        "M1",
        "gemma-4-31b",
        "lfm-2-5-24b",
        "nemotron-3-5-lightning",
        "qwen3-5-9b",
        "nemotron-3-5-super-vl",
    }
    glimmer = runner_config("research/configs/pilot-h4-muse-glimmer-30b.json")
    assert glimmer["items"] == h4["drawn"]["gatemem"][:300]
    h2 = RESULT["pilots"]["H2"]
    assert (h2["variance_slice"]["items"], h2["variance_slice"]["seeds"]) == (100, [2, 3])
    assert h2["variance_slice"]["drawn"] == h2["drawn"]["longmemeval"][:100]
    # The reserve: what the ceiling of 150 leaves above the pilots' high estimates.
    assert RESULT["ceiling_usd"] == 150
    assert RESULT["reserve_usd"] == pytest.approx(150 - RESULT["total"]["high"])
    assert RESULT["reserve_usd"] > 0
    assert RESULT["caps"]["H5"] <= 150 - RESULT["reserve_usd"] + 0.01
    h1 = RESULT["pilots"]["H1"]
    vs = h1["variance_slice"]
    assert (vs["items"], vs["seeds"]) == (300, [2, 3])
    assert vs["drawn"] == h1["drawn"]["gatemem"][:300]
    conds = h1["conditions"]
    assert h1["sessions"]["gatemem_variance_slice"] == {c: 300 * 2 for c in conds}
    assert h1["sessions"]["gatemem"] == {c: 2218 for c in conds}
    # Its sessions are priced into H1's cost, and so into every cap from H1's on.
    part = h1["cost_by_part"]["gatemem variance slice (seeds 2 and 3)"]
    gatemem = h1["cost_by_part"]["gatemem"]
    assert 0 < part["high"] < gatemem["high"]
    slice_config = runner_config("research/configs/pilot-h1-gatemem-seeds.json")
    whole = runner_config("research/configs/pilot-h1-gatemem.json")
    assert slice_config["items"] == whole["items"][:300]
    assert (slice_config["seeds"], whole["seeds"]) == ([2, 3], [1])
    for key in ("conditions", "store", "preset", "judge", "openrouter_provider", "spend_cap_usd"):
        assert slice_config[key] == whole[key], key
    assert runner_config("research/configs/pilot-h1.json")["suite"] == [
        "pilot-h1-gatemem.json",
        "pilot-h1-mem-inv.json",
        "pilot-h1-gatemem-seeds.json",
    ]


def test_no_variance_slice_precedes_a_registered_arm_in_any_suite() -> None:
    # Card PC11's review: a slice spends its run's cap, so it runs after every registered arm.
    slices = {
        Path(r["path"]).name
        for pilot in CONFIG["pilots"].values()
        for r in pilot["runner_configs"]
        if r.get("variance_slice")
    }
    assert slices == {
        "pilot-h1-gatemem-seeds.json",
        "pilot-h2-medium-seeds.json",
        "pilot-h2-strict-seeds.json",
    }
    for pilot in CONFIG["pilots"].values():
        for r in pilot["runner_configs"]:
            if "suite" not in r:
                continue
            seen_slice = False
            for member in r["suite"]:
                if member in slices:
                    seen_slice = True
                else:
                    assert not seen_slice, (r["path"], member)
            assert runner_config(r["path"])["suite"] == r["suite"]
        order = [Path(r["path"]).name for r in pilot["runner_configs"] if "suite" not in r]
        firsts = [i for i, n in enumerate(order) if n in slices]
        if firsts:
            assert all(n in slices for n in order[firsts[0] :]), order


@needs_result
def test_the_judge_ignoring_reasoning_off_is_a_sensitivity() -> None:
    assert RESULT is not None
    sens = RESULT["sensitivities"]["judge_reasoning_ignored"]
    assert sens["total_high"] > RESULT["total"]["high"]
    assert "H1 would end incomplete" in sens["why"]


@needs_result
def test_l3s_variance_pilot_runs_from_a_pilot_copy_on_the_rosters_m1() -> None:
    assert RESULT is not None
    roster = load_config(REPO / "research" / "configs" / "pilot-roster.json")["roster"]
    m1 = next(e for e in roster if e["slot"] == "M1")
    base = runner_config("research/configs/l3-pilot.json")
    copy = runner_config("research/configs/pilot-h3-l3.json")
    assert copy["openrouter_provider"] == {"answer": m1["routing"], "answer_model": m1["model"]}
    for key in ("benchmark", "data", "items", "model", "seeds"):
        assert copy[key] == base[key], key
    # Its three seeds are H3's spread across seeds (card L3's design, kept by card PC11).
    assert copy["seeds"] == [1, 2, 3]
    assert "spend_cap_usd" not in copy


def check_paths_are_relative(config: Mapping[str, Any]) -> None:
    for key in ("data", "cassettes"):
        assert not Path(str(config[key])).is_absolute()


@needs_result
def test_the_runner_configs_use_relative_paths() -> None:
    assert RESULT is not None
    for pilot in RESULT["pilots"].values():
        for run in pilot.get("runner_configs", []):
            for config in members(run["config"]):
                check_paths_are_relative(config)
