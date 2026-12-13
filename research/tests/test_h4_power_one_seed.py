"""Card PC11's review: H4's score TOST at one seed over six models.

The script is research/scripts/h4_power_one_seed.py.

The one-seed composite null is the distributions on {-1, 0, 1} with mean on the margin; the
amendment's rule lets H4 decide only when that level holds at the decision alpha and the power at
761 items is at least 0.8 at every rate the registered size claims.
"""

from __future__ import annotations

import json

from scripts import h4_power_one_seed as h
from scripts.results_io import REPO, load_config

CONFIG = load_config(REPO / "research" / "configs" / "h4-power-one-seed.json")
RESULT = json.loads(
    (REPO / "research" / "results" / "h4-power-one-seed.json").read_text(encoding="utf-8")
)


def test_the_config_is_h4s_run_as_card_pc11_amends_it() -> None:
    assert (CONFIG["arms"], CONFIG["seeds_per_item"], CONFIG["items"]) == (6, 1, 761)
    assert CONFIG["margin"] == 0.05 and CONFIG["decision_alpha"] == 0.01
    assert CONFIG["rate_bound"] == 0.1 and CONFIG["target_power"] == 0.8


def test_the_decision_is_the_conjunction_of_level_and_power() -> None:
    assert RESULT["decides"] == (RESULT["level_holds"] and RESULT["power_holds"])
    assert RESULT["level"]["0.01"]["holds"] is RESULT["level_holds"]
    claimed = [c for c in RESULT["cells"] if c["rate"] <= CONFIG["rate_bound"]]
    worst = min(c["power"]["0.01"]["761"] for c in claimed)
    assert RESULT["worst_claimed"]["power"] == worst
    assert RESULT["power_holds"] == (worst >= 0.8)


def test_the_committed_rerun_finds_the_level_held_and_the_power_short() -> None:
    # The figures the pre-registration's H4 amendment quotes.
    assert RESULT["level_holds"] is True
    assert RESULT["power_holds"] is False
    assert RESULT["decides"] is False


def test_a_small_rerun_applies_the_same_rule() -> None:
    small = {**CONFIG, "simulations": 50, "sizes": [761], "rates": [0.02], "kappas": [0.25]}
    out = h.compute(small)
    assert out["decides"] == (out["level_holds"] and out["power_holds"])
    # Power at a low rate with correlated arms is high; the level is the full search's.
    for alpha, found in RESULT["level"].items():
        assert out["level"][alpha]["level"] == found["level"], alpha
        assert out["level"][alpha]["holds"] == found["holds"], alpha
