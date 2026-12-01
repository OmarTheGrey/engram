"""The limits every live runner config carries (lead-decisions items 3 and 4).

The turn limit is 8 model calls a session in every experiment config the
runner reads, and in the smoke run's configs, which check H1's live path
(item 4). Each experiment config's spend ceiling is 1.25 times its run's
high cost estimate (item 3), in the dollars the runner meters: the runner's
ledger prices each call at pi-ai 1.3.0's catalogue cost (`model.cost`,
`calculateCost`), not at the OpenRouter list price the cost table uses, so
the ceiling is the table's high token counts (the `decided` reading, the
lead's models) priced at pi-ai's catalogue (the coordinator's decision of
2026-11-21, docs/log/2026-11-21-answers-decision-ceilings-in-ledger-dollars.md).

The catalogue prices the ceilings were computed with, and each model's
list-to-catalogue ratio, are typed once in research/configs/spend-ratios.json
(card X22), which the runner reads to convert its ledger to billed dollars
under the programme-wide spend cap; a test here fails if pi-ai's catalogue
changes them, since a ceiling computed at one price bounds another spend at
another, or if a ratio is not the list price over the catalogue's. Every
figure is tied to its run or its model in the pre-registration, so a number
typed there is checked against the committed table (AGENTS.md rule 9).
"""

from __future__ import annotations

import json
import re
from typing import Any

import pytest

from scripts.results_io import REPO, load_config

CONFIGS = REPO / "research" / "configs"
TABLE = load_config(REPO / "research" / "results" / "h2-cost-table.json")
LIST_PRICES = load_config(CONFIGS / "openrouter-prices.json")["models"]
PREREG = (REPO / "docs" / "research" / "preregistration.md").read_text(encoding="utf-8")
CATALOGUE = (
    REPO / "packages/runner/node_modules/@earendil-works/pi-ai/dist/providers/data/openrouter.json"
)

# The ratio data the runner reads (card X22): per model, pi-ai 1.3.0's
# catalogue price (input, output; dollars per million tokens), as the ceilings
# use it, and the list price over it, input and output apart; null for a model
# with no catalogue price, which has no ratio.
SPEND_RATIOS = load_config(CONFIGS / "spend-ratios.json")["models"]
PI_AI_PRICES = {
    model: (entry["catalogue"]["input"], entry["catalogue"]["output"])
    for model, entry in SPEND_RATIOS.items()
    if entry["catalogue"] is not None
}
RATIOS = {
    model: (entry["ratio"]["input"], entry["ratio"]["output"])
    for model, entry in SPEND_RATIOS.items()
    if entry["ratio"] is not None
}

# Each experiment config of the runner, and the cost-table rows of its run.
RUNS = {
    "h1-gatemem.json": ("h1-gatemem/",),
    "h1-mem-inv.json": ("h1-mem-inv/", "h1-mem-inv-notes/"),
    "h2-longmemeval-c2.json": ("h2-longmemeval/C2",),
    "h2-longmemeval-c5-medium.json": ("h2-longmemeval/C5",),
}
SMOKE = ("smoke-h1-gatemem.json", "smoke-h1-mem-inv.json")


def lead_models() -> dict[str, str]:
    option = TABLE["decided"]["item_1"]
    return {k: str(v) for k, v in TABLE["options"]["item_1"][option].items()}


def registered_models() -> set[str]:
    """The lead's three models and the judges of the registered experiment configs."""
    judges = {
        str(load_config(CONFIGS / name)["judge"]["model"])
        for name in RUNS
        if "judge" in load_config(CONFIGS / name)
    }
    return set(lead_models().values()) | judges


def list_price(model: str) -> tuple[float, float]:
    """A model's list price: the 2026-11-20 fetch, or the one its ratio entry names."""
    listed = SPEND_RATIOS[model].get("list") or LIST_PRICES[model]
    return (listed["input"], listed["output"])


def expected_ratio(listed: float, catalogue: float) -> float | None:
    """The ratio rule of spend-ratios.json: list over catalogue; 0 for a free model; none when the catalogue is free and the list is not."""
    if listed == 0:
        return 0.0
    if catalogue == 0:
        return None
    return listed / catalogue


def run_rows(prefixes: tuple[str, ...]) -> list[tuple[dict[str, Any], str]]:
    """The run's rows, each with the model it is priced as."""
    m1 = lead_models()["M1"]
    rows = [r for r in TABLE["rows"] if any(r["id"].startswith(p) for p in prefixes)]
    assert rows, f"no cost-table row for {prefixes}"
    out = []
    for row in rows:
        assert row["role"] in ("M1", None), f"{row['id']} is priced for {row['role']}"
        out.append((row, m1 if row["role"] == "M1" else next(iter(row["dollars_decided"]))))
    return out


def high(prefixes: tuple[str, ...], prices: dict[str, tuple[float, float]]) -> float:
    total = 0.0
    for row, model in run_rows(prefixes):
        price_in, price_out = prices[model]
        total += (
            row["prompt_tokens"]["high"] * price_in + row["completion_tokens"]["high"] * price_out
        )
    return total / 1e6


def catalogue_entry(model: str) -> dict[str, Any]:
    found = catalogue_entries(model)
    assert len(found) == 1, f"{model}: {len(found)} catalogue entries"
    return found[0]


def catalogue_entries(model: str) -> list[dict[str, Any]]:
    data = json.loads(CATALOGUE.read_text(encoding="utf-8"))
    found: list[dict[str, Any]] = []

    def walk(node: Any) -> None:
        if isinstance(node, dict):
            if node.get("id") == model.removeprefix("openrouter/") and node.get("api") == (
                "openai-completions"
            ):
                found.append(node)
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    walk(data)
    return found


def prereg_line(pattern: str) -> re.Match[str]:
    found = list(re.finditer(pattern, PREREG, flags=re.M))
    assert len(found) == 1, f"{len(found)} lines match {pattern}"
    return found[0]


def number(text: str) -> float:
    return float(text.replace(",", ""))


def test_every_experiment_config_of_the_runner_is_listed() -> None:
    experiments = sorted(
        path.name
        for path in CONFIGS.glob("*.json")
        if load_config(path).get("kind") == "experiment"
        and load_config(path).get("benchmark") in ("gatemem", "mem-inv-bench", "longmemeval")
    )
    assert experiments == sorted(RUNS)


@pytest.mark.parametrize("name", sorted(RUNS) + list(SMOKE))
def test_the_turn_limit_is_8(name: str) -> None:
    assert load_config(CONFIGS / name)["turn_limit"] == 8


def test_the_lead_models_and_judges_are_the_recorded_ones() -> None:
    # Every registered model has a catalogue price and a ratio; the file may
    # hold more, the pilots' models (card PC2), with or without a ratio.
    assert registered_models() <= set(PI_AI_PRICES)
    assert registered_models() <= set(RATIOS)


@pytest.mark.parametrize("model", sorted(PI_AI_PRICES))
def test_pi_ais_catalogue_price_is_the_one_the_ceilings_use(model: str) -> None:
    cost = catalogue_entry(model)["cost"]
    assert (cost["input"], cost["output"]) == PI_AI_PRICES[model]
    assert not cost.get("tiers"), f"{model}: a tiered price changes what a call costs"


@pytest.mark.parametrize("model", sorted(SPEND_RATIOS))
def test_each_ratio_is_the_list_price_over_the_catalogue_price(model: str) -> None:
    # The rule of spend-ratios.json, input and output apart (card X22).
    listed = list_price(model)
    if model not in PI_AI_PRICES:
        # No catalogue price: pi-ai's catalogue has no entry for it, so it has
        # no ratio; recording a ratio here is the step that lets it run under
        # the cap, once the catalogue (or the definition it is called through)
        # prices it.
        assert not catalogue_entries(model), f"{model} is priced in pi-ai's catalogue: record it"
        assert model not in RATIOS
        return
    expected = [expected_ratio(lp, cp) for lp, cp in zip(listed, PI_AI_PRICES[model], strict=True)]
    if None in expected:
        assert model not in RATIOS
        return
    assert RATIOS[model] == pytest.approx(expected, abs=5e-5)


def test_the_ratio_rule_bills_a_free_model_at_0_and_refuses_a_free_catalogue_under_a_list_price() -> (
    None
):
    assert expected_ratio(0.0, 0.0) == 0.0
    assert expected_ratio(0.0, 0.5) == 0.0
    assert expected_ratio(1.0, 0.0) is None
    assert expected_ratio(1.32, 0.66) == 2.0


def test_the_pilots_judge_is_recorded_with_its_list_price_and_no_ratio() -> None:
    # The lead's answer of 2026-12-01: both judges of the pilots are gpt-6.1-terra,
    # listed at 1 and 5 dollars per million; pi-ai 1.3.0's catalogue does not price it.
    terra = "openrouter/openai/gpt-6.1-terra"
    assert list_price(terra) == (1.0, 5.0)
    assert terra not in RATIOS


@pytest.mark.parametrize("model", sorted(registered_models()))
def test_the_list_to_catalogue_ratio_is_recorded_and_registered(model: str) -> None:
    listed = LIST_PRICES[model]
    ratio = (listed["input"] / PI_AI_PRICES[model][0], listed["output"] / PI_AI_PRICES[model][1])
    assert ratio == pytest.approx(RATIOS[model], abs=5e-5)
    line = prereg_line(
        rf"^- .*`{re.escape(model)}`: list ([\d.]+) and ([\d.]+), pi-ai ([\d.]+) and ([\d.]+), "
        r"ratio ([\d.]+) and ([\d.]+)\.$"
    )
    stated = [float(g) for g in line.groups()]
    assert stated[:2] == [listed["input"], listed["output"]]
    assert stated[2:4] == list(PI_AI_PRICES[model])
    assert stated[4:] == pytest.approx(list(RATIOS[model]), abs=5e-5)


@pytest.mark.parametrize("name", sorted(RUNS))
def test_the_table_tokens_give_back_its_own_list_dollars(name: str) -> None:
    listed = {m: (p["input"], p["output"]) for m, p in LIST_PRICES.items()}
    table = sum(row["dollars_decided"][model]["high"] for row, model in run_rows(RUNS[name]))
    # The table rounds each row's dollars to six decimals.
    assert high(RUNS[name], listed) == pytest.approx(table, abs=1e-6 * len(run_rows(RUNS[name])))


@pytest.mark.parametrize("name", sorted(RUNS))
def test_the_ceiling_is_125_percent_of_the_high_estimate_in_ledger_dollars(name: str) -> None:
    config = load_config(CONFIGS / name)
    assert config["model"] == "prereg/M1"
    assert TABLE["ceiling_factor"] == 1.25
    assert config["spend_ceiling_usd"] == round(1.25 * high(RUNS[name], PI_AI_PRICES), 2)


@pytest.mark.parametrize("name", sorted(RUNS))
def test_the_pre_registration_names_each_runs_ceiling_and_estimates(name: str) -> None:
    config = load_config(CONFIGS / name)
    line = prereg_line(
        rf"^- .*`research/configs/{re.escape(name)}`: ([\d,]+\.\d\d) \(high estimate "
        r"([\d,]+\.\d\d) in ledger dollars, ([\d,]+\.\d\d) at list prices\)\.$"
    )
    ceiling, ledger, listed = (number(g) for g in line.groups())
    prices = {m: (p["input"], p["output"]) for m, p in LIST_PRICES.items()}
    assert ceiling == config["spend_ceiling_usd"]
    assert ledger == round(high(RUNS[name], PI_AI_PRICES), 2)
    assert listed == round(high(RUNS[name], prices), 2)


def test_the_catalogue_is_the_one_pi_ai_ships() -> None:
    package = json.loads(CATALOGUE.parents[3].joinpath("package.json").read_text("utf-8"))
    assert package["version"] == "1.3.0"
