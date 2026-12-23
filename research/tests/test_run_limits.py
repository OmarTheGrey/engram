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
from pathlib import Path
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

# The ratio data the runner reads (card X22): per model, its catalogue price
# (input, output, cache_read; dollars per million tokens), pi-ai 1.3.0's or,
# for a model pi-ai does not list, the one its `catalogue_source` names
# (packages/runner/src/model/custom-models.json, card PC2), and per endpoint
# the price billed there, its source and its ratio over the catalogue. The
# registered models' `list` entries are OpenRouter's model-list price, which
# the ceilings use; the ratios of the ceilings are theirs.
SPEND_RATIOS = load_config(CONFIGS / "spend-ratios.json")["models"]
LIST = "list"
ENDPOINTS = load_config(CONFIGS / "openrouter-endpoints.json")
CUSTOM_MODELS = "packages/runner/src/model/custom-models.json"
SNAPSHOTS = "research/configs/openrouter-endpoints/"
PI_AI_PRICES = {
    model: (entry["catalogue"]["input"], entry["catalogue"]["output"])
    for model, entry in SPEND_RATIOS.items()
    if entry["catalogue"] is not None and "catalogue_source" not in entry
}
RATIOS = {
    model: (entry["endpoints"][LIST]["ratio"]["input"], entry["endpoints"][LIST]["ratio"]["output"])
    for model, entry in SPEND_RATIOS.items()
    if entry["catalogue"] is not None
    and LIST in entry["endpoints"]
    and entry["endpoints"][LIST]["ratio"] is not None
}
PARTS = ("input", "output", "cache_read")
ENTRIES = sorted(
    (model, endpoint) for model, entry in SPEND_RATIOS.items() for endpoint in entry["endpoints"]
)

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


def expected_ratio(price: float, catalogue: float) -> float | None:
    """The ratio rule of spend-ratios.json: price over catalogue.

    0 where the price is 0; none where a price above 0 meets a catalogue of 0.
    """
    if price == 0:
        return 0.0
    if catalogue == 0:
        return None
    return price / catalogue


def snapshot_price(path: Path, endpoint: str) -> dict[str, float]:
    """The price a dated listing (OpenRouter's endpoint list as served) gives an endpoint tag.

    Its pricing is in dollars per token, as strings; here per million. An
    endpoint that lists no cache-read price reads 0 for it.
    """
    data = json.loads(path.read_text(encoding="utf-8"))["data"]
    (found,) = [e for e in data["endpoints"] if e["tag"] == endpoint]
    pricing = found["pricing"]
    per_million = {
        "input": pricing["prompt"],
        "output": pricing["completion"],
        "cache_read": pricing.get("input_cache_read", "0"),
    }
    return {part: round(float(value) * 1e6, 9) for part, value in per_million.items()}


def custom_cost(path: Path, model: str) -> dict[str, Any]:
    """The `cost` custom-models.json gives a model, `provider/model-id` as the ledger names it."""
    provider, _, model_id = model.partition("/")
    models = json.loads(path.read_text(encoding="utf-8"))["models"]
    (found,) = [m for m in models if m["provider"] == provider and m["id"] == model_id]
    return dict(found["cost"])


def listed_price(source: str, model: str, endpoint: str) -> dict[str, float]:
    """The price an entry's source lists for the model at the endpoint."""
    if source.startswith("research/configs/openrouter-prices.json"):
        assert endpoint == LIST, f"{model}: the model list prices the list entry only"
        return dict(LIST_PRICES[model])
    if source.startswith("research/configs/openrouter-endpoints.json"):
        (found,) = [e for e in ENDPOINTS["models"][model]["endpoints"] if e["tag"] == endpoint]
        return {part: found[part] for part in PARTS}
    if source.startswith(SNAPSHOTS):
        # A dated listing, research/configs/openrouter-endpoints/<date>/<file>.json (card PC2).
        path = source.split(" ")[0]
        assert re.fullmatch(
            r"research/configs/openrouter-endpoints/\d{4}-\d\d-\d\d/[^/]+\.json", path
        )
        return snapshot_price(REPO / path, endpoint)
    raise AssertionError(f"{model} at {endpoint}: no check for the source {source}")


def catalogue_cost(model: str) -> dict[str, Any]:
    """The catalogue cost a model's entry is checked against: pi-ai's, or its catalogue_source's."""
    source = SPEND_RATIOS[model].get("catalogue_source")
    if source is None:
        return dict(catalogue_entry(model)["cost"])
    assert source == CUSTOM_MODELS, f"{model}: no check for the catalogue source {source}"
    # A pi-ai catalogue entry of the same id wins over a custom definition (custom-models.json),
    # unless the definition replaces the catalogue's price alone (card PC11, Gemma 4 31B).
    if not replaces_catalogue_price(REPO / source, model):
        assert not catalogue_entries(model), (
            f"{model} is in pi-ai's catalogue: drop catalogue_source"
        )
    return custom_cost(REPO / source, model)


def replaces_catalogue_price(path: Path, model: str) -> bool:
    """Whether custom-models.json marks the model's entry to replace a listed model's price."""
    provider, _, model_id = model.partition("/")
    models = json.loads(path.read_text(encoding="utf-8"))["models"]
    found = [m for m in models if m["provider"] == provider and m["id"] == model_id]
    return bool(found) and found[0].get("replacesCataloguePrice") is True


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
    # A pilot config (card PC3, `pilot-` prefix) is sized by its own design row and carries
    # the programme-wide cap, which no registered config sets (packages/runner/src/config.ts).
    experiments = sorted(
        path.name
        for path in CONFIGS.glob("*.json")
        if load_config(path).get("kind") == "experiment"
        and load_config(path).get("benchmark") in ("gatemem", "mem-inv-bench", "longmemeval")
        and not path.name.startswith("pilot-")
        # Card PC15: an evaluation arm's config (card PC13, `e<n>-`) runs on card PC11's roster
        # and is sized by research/results/h1-arms-cost.json, as a pilot is by its design row.
        and not re.match(r"e\d+-", path.name)
    )
    assert experiments == sorted(RUNS)
    assert not any("spend_cap_usd" in load_config(CONFIGS / name) for name in RUNS)


def test_every_evaluation_arm_config_has_the_turn_limit_and_no_ceiling_or_cap_yet() -> None:
    # Card PC15: E3's configs keep H1's turn limit; card PC19 writes the paid window's cap.
    arms = [
        load_config(path)
        for path in CONFIGS.glob("e*-*.json")
        if re.match(r"e\d+-", path.name) and load_config(path).get("kind") == "experiment"
    ]
    assert {a["name"] for a in arms} >= {
        "e3-guard-llama-guard-4",
        "e3-guard-safeguard-20b",
        "e3-guard-judge-prompt",
        "e3-guard-output-filter",
    }
    for config in arms:
        assert config["turn_limit"] == 8, config["name"]
        assert "spend_ceiling_usd" not in config and "spend_cap_usd" not in config, config["name"]


def test_every_pilot_session_config_has_the_turn_limit_and_no_run_ceiling() -> None:
    pilots = [
        load_config(path)
        for path in CONFIGS.glob("pilot-*.json")
        if load_config(path).get("kind") == "experiment"
        and load_config(path).get("benchmark") in ("gatemem", "mem-inv-bench", "longmemeval")
    ]
    assert pilots
    design = json.loads((REPO / "research/results/h1-pilot-design.json").read_text("utf-8"))
    cap_of = {
        Path(run["config"]).stem: pilot["cap_usd"]
        for pilot in design["pilots"].values()
        for run in pilot.get("runner_configs", [])
    }
    # Card PC14: an evaluation arm's configs carry their pilot's cap until card PC19 writes the
    # paid window's (the design config's arms block, which the design's result does not list).
    arms = json.loads((REPO / "research/configs/pilot-design.json").read_text("utf-8"))["arms"]
    for arm in arms.values():
        for run in arm["runner_configs"]:
            if "suite" not in run:
                cap_of[Path(run["path"]).stem] = design["pilots"][arm["pilot"]]["cap_usd"]
    for config in pilots:
        # The pilot's cumulative cap in run order (card PC3), never above the ceiling.
        assert config["spend_cap_usd"] == cap_of[config["name"]], config["name"]
        assert config["spend_cap_usd"] <= 250, config["name"]
        assert config["turn_limit"] == 8, config["name"]
        assert "spend_ceiling_usd" not in config, config["name"]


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
    if model in registered_models():
        assert not cost.get("tiers"), f"{model}: a tiered price changes what a call costs"


@pytest.mark.parametrize("model", sorted(SPEND_RATIOS))
def test_each_catalogue_price_is_its_sources_and_a_model_without_one_has_no_ratio(
    model: str,
) -> None:
    entry = SPEND_RATIOS[model]
    if entry["catalogue"] is not None:
        cost = catalogue_cost(model)
        assert entry["catalogue"] == {
            "input": cost["input"],
            "output": cost["output"],
            "cache_read": cost["cacheRead"],
        }
        if cost.get("tiers"):
            # The runner splits a call at the base catalogue price; above a tier
            # that split is wrong unless one ratio holds for all three parts,
            # when the billed figure is the ledger cost times that ratio.
            for endpoint in entry["endpoints"].values():
                ratio = endpoint["ratio"]
                assert ratio is None or len(set(ratio.values())) == 1, f"{model}: tiered"
        return
    # Recording its catalogue price and an endpoint's ratio is the step that
    # lets it run under the cap, once the catalogue (or the definition it is
    # called through) prices it.
    assert not catalogue_entries(model), f"{model} is priced in pi-ai's catalogue: record it"
    assert all(e["ratio"] is None for e in entry["endpoints"].values())


@pytest.mark.parametrize(("model", "endpoint"), ENTRIES)
def test_each_endpoint_price_is_its_sources_and_its_ratio_the_price_over_the_catalogue(
    model: str, endpoint: str
) -> None:
    # The format of spend-ratios.json (card X22): input, output and cache_read apart.
    entry = SPEND_RATIOS[model]["endpoints"][endpoint]
    listed = listed_price(entry["source"], model, endpoint)
    assert {part: entry["price"][part] for part in PARTS} == pytest.approx(
        {part: listed[part] for part in PARTS}, abs=1e-9
    )
    catalogue = SPEND_RATIOS[model]["catalogue"]
    # Card PC11's review: a metered price set above the listed one so the ledger cannot fall below
    # the bill (no cache-read price listed, or a cache-write price above input); the ratio is it.
    metered = entry.get("metered", entry["price"])
    if "metered" in entry:
        assert entry.get("metering"), f"{model} at {endpoint}: a metered price says why"
        for part in PARTS:
            assert metered[part] >= entry["price"][part], f"{model} at {endpoint}: {part}"
    expected = {part: expected_ratio(metered[part], catalogue[part]) for part in PARTS}
    if None in expected.values():
        assert entry["ratio"] is None
        return
    assert set(entry["ratio"]) == set(PARTS)
    for part in PARTS:
        want = expected[part]
        assert want is not None
        got = entry["ratio"][part]
        if endpoint == LIST:
            # The registered ratios, four decimals as the pre-registration states them.
            assert got == pytest.approx(want, abs=5e-5)
        else:
            # Rounded up to six decimals: never billed below the endpoint's price.
            assert want <= got < want + 1e-6 + 1e-12, f"{model} at {endpoint}: {part}"


BASE_PRICING = ("prompt", "completion", "input_cache_read")


def is_zero(value: Any) -> bool:
    """A pricing value that bills nothing: 0, a string reading 0, or an empty list."""
    if isinstance(value, bool):
        return False
    if isinstance(value, int | float):
        return value == 0
    if isinstance(value, str):
        try:
            return float(value) == 0
        except ValueError:
            return False
    return isinstance(value, list) and not value


def served_other(source: str, model: str, endpoint: str) -> dict[str, Any]:
    """The endpoint's served pricing keys other than the three the ratios convert, zeros dropped."""
    if source.startswith("research/configs/openrouter-endpoints.json"):
        path = REPO / ENDPOINTS["models"][model]["response"]
    else:
        path = REPO / source.split(" ")[0]
    data = json.loads(path.read_text(encoding="utf-8"))["data"]
    (found,) = [e for e in data["endpoints"] if e["tag"] == endpoint]
    return {k: v for k, v in found["pricing"].items() if k not in BASE_PRICING and not is_zero(v)}


@pytest.mark.parametrize(("model", "endpoint"), [e for e in ENTRIES if e[1] != LIST])
def test_each_endpoint_records_every_other_pricing_key_it_is_served_with(
    model: str, endpoint: str
) -> None:
    # Card PC10's review: the price check compares these with the live listing.
    entry = SPEND_RATIOS[model]["endpoints"][endpoint]
    assert entry.get("pricing_other", {}) == served_other(entry["source"], model, endpoint)
    windows = [o for o in entry.get("pricing_other", {}).get("overrides", []) if "utc_start" in o]
    assert not windows, f"{model} at {endpoint}: a time-window price the cap cannot convert"


@pytest.mark.parametrize(
    ("model", "endpoint"),
    [e for e in ENTRIES if "/2026-12-13/" in SPEND_RATIOS[e[0]]["endpoints"][e[1]]["source"]],
)
def test_a_pc11_pin_is_never_metered_below_its_bill(model: str, endpoint: str) -> None:
    # Card PC11's review: an endpoint that lists no cache-read price is metered at its input
    # price for cache reads, and one whose cache-write price is above its input price is metered
    # at that for input, since the ledger has no cache-write term.
    entry = SPEND_RATIOS[model]["endpoints"][endpoint]
    path = REPO / entry["source"].split(" ")[0]
    data = json.loads(path.read_text(encoding="utf-8"))["data"]
    (found,) = [e for e in data["endpoints"] if e["tag"] == endpoint]
    pricing = found["pricing"]
    metered = entry.get("metered", entry["price"])
    if pricing.get("input_cache_read") is None:
        assert metered["cache_read"] == entry["price"]["input"], model
    write = float(pricing.get("input_cache_write", "0")) * 1e6
    assert metered["input"] >= max(entry["price"]["input"], write) - 1e-9, model


def test_the_zero_rule_of_pricing_other() -> None:
    assert is_zero(0) and is_zero("0") and is_zero("0.0") and is_zero([])
    assert not is_zero(0.5) and not is_zero("0.01") and not is_zero([{}]) and not is_zero(False)


def test_each_registered_pin_has_an_entry_at_its_endpoint() -> None:
    # The runner bills a pinned OpenRouter model at its endpoint's entry.
    for model, pin in ENDPOINTS["pins"].items():
        if model in PI_AI_PRICES and not catalogue_entry(model)["cost"].get("tiers"):
            assert pin["tag"] in SPEND_RATIOS[model]["endpoints"], f"{model} at {pin['tag']}"


def test_the_ratio_rule_bills_a_free_price_at_0_and_no_ratio_for_a_free_catalogue() -> None:
    assert expected_ratio(0.0, 0.0) == 0.0
    assert expected_ratio(0.0, 0.5) == 0.0
    assert expected_ratio(1.0, 0.0) is None
    assert expected_ratio(1.32, 0.66) == 2.0


def test_a_dated_listing_and_custom_models_json_are_read_as_card_pc2_writes_them(
    tmp_path: Path,
) -> None:
    # The shapes of PC2's sources, so its entries are checked once it adds them.
    listing = tmp_path / "openai_gpt-6.1-terra.json"
    pricing = {"prompt": "0.000001", "completion": "0.000005", "input_cache_read": "0.00000005"}
    endpoint: dict[str, Any] = {"tag": "openai", "pricing": pricing}
    listing.write_text(json.dumps({"data": {"endpoints": [endpoint]}}), encoding="utf-8")
    assert snapshot_price(listing, "openai") == {"input": 1.0, "output": 5.0, "cache_read": 0.05}
    del pricing["input_cache_read"]
    listing.write_text(json.dumps({"data": {"endpoints": [endpoint]}}), encoding="utf-8")
    assert snapshot_price(listing, "openai")["cache_read"] == 0.0
    custom = tmp_path / "custom-models.json"
    cost = {"input": 1, "output": 5, "cacheRead": 0.05, "cacheWrite": 1.25}
    custom.write_text(
        json.dumps(
            {"models": [{"provider": "openrouter", "id": "openai/gpt-6.1-terra", "cost": cost}]}
        ),
        encoding="utf-8",
    )
    assert custom_cost(custom, "openrouter/openai/gpt-6.1-terra") == cost
    with pytest.raises(ValueError):
        custom_cost(custom, "openrouter/openai/other")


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


@pytest.mark.parametrize("name", sorted(RUNS) + list(SMOKE) + ["b1-gatemem-reference.json"])
def test_each_ceiling_names_the_model_it_was_computed_for(name: str) -> None:
    # Card PC10's review: the ceilings are V4 Pro's ledger dollars (the cost table's decided M1),
    # kept as the record; the runner refuses a live run on any other model until recomputed.
    config = load_config(CONFIGS / name)
    want = lead_models()["M1"] if config["model"] == "prereg/M1" else config["model"]
    assert config["spend_ceiling_model"] == want, name
    if config["model"] == "prereg/M1":
        assert config["openrouter_provider"]["answer_model"] != want, name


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
