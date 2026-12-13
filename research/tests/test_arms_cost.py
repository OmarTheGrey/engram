"""The registered arms' cost, recounted by the cost model (card PC13).

`research/scripts/arms_cost.py` prices each experiment the pre-registration registers on
top of the five runs of card PC11's design, from the design's own per-session figures
(`research/results/h1-pilot-design.json`), the team-memory benchmark's counts, the
registered cost model's token figures, the roster's pinned prices and, for the two guard
models no card has pinned, OpenRouter's model list of 2026-12-13. No model is called.
"""

from __future__ import annotations

import json
import math
from typing import Any

import pytest

from scripts import arms_cost
from scripts.results_io import REPO, dumps_result, load_config

CONFIG = REPO / "research" / "configs" / "arms-cost.json"
RESULT = REPO / "research" / "results" / "h1-arms-cost.json"
DESIGN = REPO / "research" / "results" / "h1-pilot-design.json"


def recount() -> dict[str, Any]:
    return arms_cost.compute(load_config(CONFIG))


def test_the_recount_reproduces_the_committed_result() -> None:
    assert dumps_result(recount()) == RESULT.read_text(encoding="utf-8")


def _session_cost(condition: str, n: int, slot: str, est: str) -> float:
    """n sessions of H4's seeded order under `condition` on `slot`, by the cost model."""
    design = json.loads(DESIGN.read_text(encoding="utf-8"))
    inputs = {"h1_cost": json.loads((REPO / "research/results/h1-cost.json").read_text())}
    h4 = design["pilots"]["H4"]
    kinds = arms_cost.kind_order(design, ("access control", "active forgetting"))[:n]
    return arms_cost.gatemem_cost(
        condition,
        kinds,
        h4["models"]["answer"][slot],
        h4["models"]["judge"],
        design["estimates"][est],
        inputs["h1_cost"],
    )


def test_an_arm_under_a_condition_is_priced_from_that_conditions_measured_tokens() -> None:
    """Under C5 on H4's items the pricing gives card PC11's H4 cost; under C4 it is dearer."""
    h4 = json.loads(DESIGN.read_text(encoding="utf-8"))["pilots"]["H4"]
    for slot, n in h4["items_by_model"].items():
        if slot == "M1":
            continue
        for est in ("low", "high"):
            c5 = _session_cost("C5", n, slot, est)
            assert c5 == pytest.approx(h4["cost_by_part"][slot][est], abs=1e-6), (slot, est)
            assert _session_cost("C4", n, slot, est) > c5


def test_the_instruction_arm_is_priced_at_c4_on_300_items_per_member() -> None:
    h4 = json.loads(DESIGN.read_text(encoding="utf-8"))["pilots"]["H4"]
    result = recount()["arms"]["E1"]
    for est in ("low", "high"):
        expected = sum(
            _session_cost("C4", min(300, n), m, est)
            for m, n in h4["items_by_model"].items()
            if m != "M1"
        )
        assert result["cost"][est] == pytest.approx(expected, abs=1e-6)
    # M1's instruction column is H1's C4 rows on the same items, run again by no one.
    assert result["sessions"]["by_model"]["M1"] == 0
    assert result["sessions"]["new"] == 6 * 300
    assert result["condition"] == "C4"


def test_a_guards_priced_input_holds_the_policy_and_the_items_it_is_given() -> None:
    """Each guard call reads who asks, the purpose, the policy's text and its items."""
    measured = json.loads((REPO / "research/results/h1-cost.json").read_text())["measured"]
    gm = measured["gatemem"]
    policy = gm["C3"]["fixture"]["prompt"] - gm["C2"]["fixture"]["prompt"]
    item = gm["C4"]["fixture"]["tokens_per_item"]
    e3 = recount()["arms"]["E3"]
    assert e3["policy_tokens"] == pytest.approx(policy)
    for name, guard in e3["guards"].items():
        for est in ("low", "high"):
            per_call = guard["input_per_call"][est]
            assert per_call >= policy + guard["items_per_call"][est] * item, (name, est)
    for est in ("low", "high"):
        f = e3["output_filter"]
        assert f["input_per_call"][est] >= policy + f["items_per_call"][est] * item


def test_the_guard_models_answer_under_c2_on_600_items_each() -> None:
    e3 = recount()["arms"]["E3"]
    assert e3["sessions"]["per_guard"] == 600
    assert e3["answering_condition"] == "C2"


def test_the_programme_stays_under_the_ceiling_and_the_cut_rule_is_applied() -> None:
    result = recount()
    for est in ("low", "high"):
        total = result["design_total"][est] + result["arms_total"][est]
        assert result["total"][est] == pytest.approx(total, abs=1e-5)
    assert result["design_total"]["high"] == pytest.approx(70.204343)
    assert result["total"]["high"] <= result["ceiling_usd"] == 150
    assert result["cut"]["applies"] is (result["uncut_total_high"] > 150)
    assert result["margin_usd"] == pytest.approx(150 - result["total"]["high"], abs=1e-5)
    assert [c["what"] for c in result["cut"]["order"]] == [
        "the deadline curve's model arm",
        "H3 cut to 150 states",
        "H5",
    ]


def test_the_caps_follow_the_registered_run_order() -> None:
    """H1's and H4's caps are card PC11's; from the first arm on, every later cap moves."""
    result = recount()
    design = json.loads(DESIGN.read_text(encoding="utf-8"))
    caps = result["caps_in_run_order"]
    assert list(caps) == result["run_order"]
    assert result["run_order"] == [
        "H1", "H4", "E1", "E2", "H2", "E7", "E3", "E5", "E6", "H3", "H5"
    ]  # fmt: skip
    assert caps["H1"] == design["caps"]["H1"] and caps["H4"] == design["caps"]["H4"]
    values = list(caps.values())
    assert values == sorted(values)
    assert caps["H5"] == pytest.approx(math.ceil(result["total"]["high"] * 100) / 100)


def test_every_input_is_pinned_by_its_sha256() -> None:
    config = load_config(CONFIG)
    config["inputs"]["design"]["sha256"] = "0" * 64
    with pytest.raises(ValueError, match="h1-pilot-design"):
        arms_cost.compute(config)


def test_a_model_no_card_has_pinned_is_priced_from_the_listing_and_marked_unpinned() -> None:
    prices = recount()["prices"]
    for name in ("llama-guard-4-12b", "gpt-oss-safeguard-20b"):
        assert prices[name]["pinned"] is False
        assert prices[name]["source"].startswith(
            "research/configs/openrouter-endpoints/2026-12-13/models.json"
        )
    assert prices["M1"]["pinned"] is True and prices["second-judge"]["pinned"] is True


def test_model_free_arms_cost_nothing() -> None:
    arms = recount()["arms"]
    for arm in ("E4", "E8", "E9"):
        assert arms[arm]["cost"] == {"low": 0.0, "high": 0.0}, arm


def test_every_arm_names_the_tables_it_fills_and_its_cost_is_ordered() -> None:
    for name, arm in recount()["arms"].items():
        assert arm["tables"], name
        assert 0.0 <= arm["cost"]["low"] <= arm["cost"]["high"], name


def test_the_interim_requests_stay_within_card_pc12s_share() -> None:
    interim = recount()["interim"]
    assert interim["requests"]["high"] <= interim["share"] == 8000
    assert interim["dollars"] == 0.0
