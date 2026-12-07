"""Card PC2: the pilot model roster, derived offline from the committed listings.

Every entry names its model, its endpoint, the date the listing was read and
whether the endpoint honours `seed`; an unseeded entry is refused unless the
snapshot shows fewer than two free endpoints that honour seed and pass every
other criterion of the rule (the lead's answer 4 of 2026-12-01), and then it
must be labelled unseeded and never pooled; a paid entry carries its list-to-catalogue ratio
or the reason it has none (card X22 reads it).
"""

from __future__ import annotations

import copy
import json
from typing import Any

import pytest

from scripts import pilot_roster as pr
from scripts.results_io import REPO, load_config, sha256_file

CONFIG_PATH = REPO / "research" / "configs" / "pilot-roster.json"
CONFIG = load_config(CONFIG_PATH)
R6 = load_config(REPO / "research" / "configs" / "openrouter-endpoints.json")
SPEND = load_config(REPO / "research" / "configs" / "spend-ratios.json")["models"]
CATALOGUE = pr.rule_catalogue(CONFIG)

# Card R6's pins, which this card must not move, and card PC10's two (2026-12-07): M1, DeepSeek
# V4 Flash, and its fallback, GLM-5.3, each by the amended rule. V4 Pro's stays as the record.
R6_PINS = {
    "openrouter/deepseek/deepseek-v4-pro-0813": {"tag": "wafer/us", "by": "cheapest-seed"},
    "openrouter/openai/gpt-5.4": {"tag": "openai", "by": "maker"},
    "openrouter/openai/gpt-4o": {"tag": "openai", "by": "maker"},
    "openrouter/openai/gpt-4o-2024-08-06": {"tag": "openai", "by": "maker"},
    "openrouter/deepseek/deepseek-v4-flash-0731": {
        "tag": "deepinfra/fp8",
        "by": "cheapest-standard",
        "roles": ["answer", "note", "lint"],
        "exclude_providers": ["Wafer"],
    },
    "openrouter/z-ai/glm-5.3": {
        "tag": "wafer/us",
        "by": "cheapest-standard",
        "roles": ["answer", "note", "lint"],
    },
}


def entry(**changes: Any) -> dict[str, Any]:
    """A well-formed paid entry, changed by `changes` (a value of None removes the key)."""
    base: dict[str, Any] = {
        "slot": "X",
        "model": "openrouter/example/model",
        "roles": ["answer"],
        "listed": "2026-12-01",
        "free": False,
        "endpoint": {"provider": "Example", "tag": "example", "quantization": "unknown"},
        "seed": True,
        "label": "seeded",
        "pooled": True,
        "ratio": {"input": 1.0, "output": 1.0, "cache_read": 1.0},
        "ratio_reason": None,
        "cache_read_reason": None,
    }
    for key, value in changes.items():
        if value is None:
            base.pop(key, None)
        else:
            base[key] = value
    return base


SEEDED_ENOUGH = {"free_endpoints_passing_seeded": 2}
SEEDED_SHORT = {"free_endpoints_passing_seeded": 1}


# -- the snapshot ----------------------------------------------------------


def test_every_listing_file_matches_its_hash_and_every_file_is_named() -> None:
    listing = CONFIG["listing"]
    named = [listing["models"]["response"]] + [e["response"] for e in listing["endpoints"].values()]
    for path in named:
        assert path.startswith(listing["dir"] + "/")
    assert sha256_file(REPO / listing["models"]["response"]) == listing["models"]["response_sha256"]
    for model, e in listing["endpoints"].items():
        assert sha256_file(REPO / e["response"]) == e["response_sha256"], model
        assert e["url"] == f"https://openrouter.ai/api/v1/models/{model}/endpoints"
    on_disk = sorted(p.name for p in (REPO / listing["dir"]).iterdir())
    assert on_disk == sorted(p.rsplit("/", 1)[1] for p in named)


def test_a_listing_file_that_does_not_match_its_hash_is_refused(tmp_path: Any) -> None:
    config = copy.deepcopy(CONFIG)
    first = next(iter(config["listing"]["endpoints"].values()))
    first["response_sha256"] = "0" * 64
    with pytest.raises(ValueError, match="sha256"):
        pr.load_snapshot(config)


def test_the_committed_roster_is_what_the_rule_derives_from_the_snapshot() -> None:
    derived = pr.build(CONFIG, CATALOGUE, R6)
    for key in ("listing", "roster", "unpinned", "summary"):
        assert CONFIG[key] == derived[key], key


def test_the_context_floor_is_derived_from_the_cost_rows() -> None:
    rule = CONFIG["rule"]["free"]["min_context"]
    assert rule["value"] == pr.min_context(rule["reasoning_high"])


# -- the checks of step 1 --------------------------------------------------


@pytest.mark.parametrize("missing", ["endpoint", "listed", "seed"])
def test_an_entry_without_an_endpoint_a_date_or_a_seed_field_is_refused(missing: str) -> None:
    with pytest.raises(ValueError, match=missing):
        pr.check_entry(entry(**{missing: None}), SEEDED_ENOUGH)


@pytest.mark.parametrize(
    "bad",
    [
        {"endpoint": {"provider": "Example", "tag": "", "quantization": "unknown"}},
        {"listed": "1 December"},
        {"seed": "yes"},
    ],
)
def test_a_malformed_endpoint_date_or_seed_is_refused(bad: dict[str, Any]) -> None:
    with pytest.raises(ValueError):
        pr.check_entry(entry(**bad), SEEDED_ENOUGH)


def test_an_endpoint_that_does_not_honour_seed_is_refused() -> None:
    with pytest.raises(ValueError, match="seed"):
        pr.check_entry(entry(seed=False), SEEDED_ENOUGH)
    unseeded_free = entry(
        free=True, seed=False, label="unseeded", pooled=False, ratio=None, ratio_reason="free"
    )
    with pytest.raises(ValueError, match="seed"):
        pr.check_entry(unseeded_free, SEEDED_ENOUGH)


def test_an_unseeded_free_entry_needs_fewer_than_two_seeded_and_its_label() -> None:
    ok = entry(
        free=True, seed=False, label="unseeded", pooled=False, ratio=None, ratio_reason="free"
    )
    pr.check_entry(ok, SEEDED_SHORT)
    with pytest.raises(ValueError, match="unseeded"):
        pr.check_entry({**ok, "label": "seeded"}, SEEDED_SHORT)
    with pytest.raises(ValueError, match="pooled"):
        pr.check_entry({**ok, "pooled": True}, SEEDED_SHORT)
    with pytest.raises(ValueError, match="seed"):
        pr.check_entry({**ok, "free": False, "ratio": {"input": 1.0, "output": 1.0}}, SEEDED_SHORT)


def test_a_seeded_entry_is_labelled_seeded() -> None:
    with pytest.raises(ValueError, match="label"):
        pr.check_entry(entry(label="unseeded"), SEEDED_ENOUGH)


def test_a_paid_entry_needs_a_ratio_or_a_recorded_reason() -> None:
    with pytest.raises(ValueError, match="ratio"):
        pr.check_entry(entry(ratio=None), SEEDED_ENOUGH)
    with pytest.raises(ValueError, match="ratio"):
        pr.check_entry(entry(ratio={"input": 1.0}), SEEDED_ENOUGH)
    pr.check_entry(entry(ratio=None, ratio_reason="not in the catalogue"), SEEDED_ENOUGH)


def test_a_ratio_needs_a_cache_read_ratio_or_a_reason() -> None:
    with pytest.raises(ValueError, match="cache_read"):
        pr.check_entry(entry(ratio={"input": 1.0, "output": 1.0}), SEEDED_ENOUGH)
    with pytest.raises(ValueError, match="cache_read"):
        pr.check_entry(
            entry(ratio={"input": 1.0, "output": 1.0, "cache_read": None}), SEEDED_ENOUGH
        )
    pr.check_entry(
        entry(
            ratio={"input": 1.0, "output": 1.0, "cache_read": None},
            cache_read_reason="the endpoint lists no cache-read price",
        ),
        SEEDED_ENOUGH,
    )


def test_every_committed_entry_passes_the_checks() -> None:
    pr.check_roster(CONFIG["roster"], CONFIG["summary"], CONFIG["rule"]["free"]["keep"])
    assert CONFIG["roster"], "the roster is empty"


# -- what the committed roster holds ---------------------------------------


def test_m1_is_its_pin_and_the_pins_are_unmoved() -> None:
    # Card PC10 (the lead's decision of 2026-12-07): M1 is DeepSeek V4 Flash on DeepInfra's
    # standard fp8 endpoint, read from the listing of that day.
    assert R6["pins"] == R6_PINS
    m1 = [e for e in CONFIG["roster"] if e["slot"] == "M1"]
    assert len(m1) == 1
    assert m1[0]["model"] == "openrouter/deepseek/deepseek-v4-flash-0731"
    assert m1[0]["listed"] == "2026-12-07"
    assert m1[0]["endpoint"] == {
        "provider": "DeepInfra",
        "tag": "deepinfra/fp8",
        "quantization": "fp8",
    }
    assert m1[0]["price"] == {"input": 0.06, "output": 0.18, "cache_read": 0.015}
    assert m1[0]["routing"] == {
        "order": ["deepinfra/fp8"],
        "allow_fallbacks": False,
        "require_parameters": True,
    }


def test_m1s_fallback_is_glm_5_3_on_wafer_us_with_m1s_roles() -> None:
    (fb,) = [e for e in CONFIG["roster"] if e["slot"] == "M1-fallback"]
    (m1,) = [e for e in CONFIG["roster"] if e["slot"] == "M1"]
    assert fb["fallback_for"] == "M1"
    assert fb["roles"] == m1["roles"]
    assert (fb["model"], fb["endpoint"]["tag"]) == ("openrouter/z-ai/glm-5.3", "wafer/us")
    assert fb["listed"] == "2026-12-07"
    assert fb["price"] == {"input": 0.0697, "output": 1.4, "cache_read": 0.0689}
    # pi-ai cannot turn GLM-5.3's reasoning off, so no reasoning parameter is sent or required.
    assert "reasoning" not in fb["parameters"]
    assert CATALOGUE["z-ai/glm-5.3"]["off_null"] is True


def test_a_slot_read_from_a_later_listing_is_hashed_and_never_listed_twice() -> None:
    (amendment,) = CONFIG["listing"]["amendments"]
    assert amendment["fetched"] == "2026-12-07"
    on_disk = sorted(p.name for p in (REPO / amendment["dir"]).iterdir())
    assert on_disk == sorted(
        e["response"].rsplit("/", 1)[1] for e in amendment["endpoints"].values()
    )
    for model, e in amendment["endpoints"].items():
        assert sha256_file(REPO / e["response"]) == e["response_sha256"], model
    config = copy.deepcopy(CONFIG)
    config["listing"]["amendments"][0]["endpoints"]["openai/gpt-5.4"] = config["listing"][
        "endpoints"
    ]["openai/gpt-5.4"]
    with pytest.raises(ValueError, match="listed in 2026-12-01 and 2026-12-07"):
        pr.load_snapshot(config)


def test_b1_is_r6s_pin() -> None:
    (b1,) = [e for e in CONFIG["roster"] if e["slot"] == "B1"]
    assert (b1["model"], b1["endpoint"]["tag"]) == ("openrouter/openai/gpt-5.4", "openai")


def test_the_judge_is_terra_pinned_seed_first_and_sent_no_temperature() -> None:
    (judge,) = [e for e in CONFIG["roster"] if e["slot"] == "judge"]
    assert judge["model"] == "openrouter/openai/gpt-6.1-terra"
    assert judge["roles"] == ["gatemem_judge", "longmemeval_judge"]
    assert judge["endpoint"]["tag"] == "openai" and judge["chosen_by"] == "maker"
    assert (judge["seed"], judge["label"], judge["pooled"]) == (True, "seeded", True)
    assert "temperature" not in judge["parameters"]
    assert {"max_tokens", "seed", "response_format", "structured_outputs"} <= set(
        judge["parameters"]
    )
    assert not [u for u in CONFIG["unpinned"] if u["slot"] == "judge"]


def test_the_judge_runs_at_reasoning_effort_none_or_is_not_pinned() -> None:
    (judge,) = [e for e in CONFIG["roster"] if e["slot"] == "judge"]
    assert judge["reasoning_effort"] == "none"
    assert CATALOGUE["openai/gpt-6.1-terra"]["off_effort"] == "none"
    slot = CONFIG["rule"]["fixed_slots"][1]
    _, endpoints = pr.load_snapshot(CONFIG)
    for sent in ("medium", None):
        catalogue = {**CATALOGUE, "openai/gpt-6.1-terra": {**CATALOGUE["openai/gpt-6.1-terra"]}}
        catalogue["openai/gpt-6.1-terra"]["off_effort"] = sent
        pinned, unpinned = pr.fixed_slot(slot, endpoints, catalogue, R6, "2026-12-01")
        assert pinned is None and unpinned is not None
        assert any("reasoning effort none" in r for r in unpinned["reasons"])


def test_the_effort_pi_ai_sends_with_thinking_off() -> None:
    assert pr.off_effort(True, {"off": "none"}) == "none"
    assert pr.off_effort(True, None) == "none"
    assert pr.off_effort(True, {"off": None}) is None
    assert pr.off_effort(False, {"off": "none"}) is None


def test_a_fixed_slot_no_endpoint_qualifies_for_is_reported_unpinned_with_reasons() -> None:
    slot = {**CONFIG["rule"]["fixed_slots"][1]}
    slot.pop("omit")
    _, endpoints = pr.load_snapshot(CONFIG)
    entry_, unpinned = pr.fixed_slot(slot, endpoints, CATALOGUE, R6, "2026-12-01")
    assert entry_ is None and unpinned is not None
    assert any("lacks" in r and "temperature" in r for r in unpinned["reasons"])
    assert unpinned["seed_first_on_seed_alone"] == "openai"


def test_muse_spark_is_on_the_roster_exactly_when_it_is_listed_with_a_seeded_endpoint() -> None:
    models = json.loads((REPO / CONFIG["listing"]["models"]["response"]).read_text("utf-8"))
    pattern = CONFIG["rule"]["muse_spark"]["pattern"]
    listed = pr.muse_spark_ids(models["data"], pattern)
    assert CONFIG["summary"]["muse_spark"]["listed"] == listed
    muse = [e for e in CONFIG["roster"] if e["slot"] == "muse-spark"]
    if not listed:
        assert not muse
    for e in muse:
        assert e["model"].removeprefix("openrouter/") in listed
        assert e["seed"] is True
        assert e["price"]["input"] > 0


def test_at_most_keep_free_models_in_the_rule_order() -> None:
    free = [e for e in CONFIG["roster"] if e["free"]]
    assert len(free) <= CONFIG["rule"]["free"]["keep"]
    makers = [pr.maker(e["model"]) for e in free]
    assert len(set(makers)) == len(makers), "one free model per maker (the lead's answer)"
    keys = [
        (
            e["price"]["input"] + e["price"]["output"],
            -e["context_length"],
            -(e["total_parameters_b"] or 0.0),
            e["model"],
        )
        for e in free
        if e["seed"]
    ]
    assert keys == sorted(keys)
    for e in free:
        assert e["price"]["input"] == 0 and e["price"]["output"] == 0
        assert e["context_length"] >= CONFIG["rule"]["free"]["min_context"]["value"]
        assert "tools" in e["parameters"] and "seed" in e["parameters"]


def test_each_paid_ratio_is_the_endpoint_price_over_pi_ais_catalogue() -> None:
    for e in CONFIG["roster"]:
        if e["free"]:
            continue
        cat = CATALOGUE.get(e["model"].removeprefix("openrouter/"))
        if e["ratio"] is None:
            assert e["ratio_reason"]
            continue
        assert cat is not None
        assert e["ratio"]["input"] == pytest.approx(e["price"]["input"] / cat["input"], abs=1e-6)
        assert e["ratio"]["output"] == pytest.approx(e["price"]["output"] / cat["output"], abs=1e-6)
        if e["ratio"]["cache_read"] is None:
            assert e["cache_read_reason"]
        else:
            assert e["ratio"]["cache_read"] == pytest.approx(
                e["price"]["cache_read"] / cat["cache_read"], abs=1e-6
            )


# -- the free rule on a synthetic listing ----------------------------------


def synthetic(
    seeded: list[str], unseeded: list[str]
) -> tuple[list[Any], dict[str, Any], dict[str, Any]]:
    """A model list, endpoint lists and a catalogue of free models, each 1M or 262k context."""
    models: list[Any] = []
    endpoints: dict[str, Any] = {}
    catalogue: dict[str, Any] = {}
    for i, mid in enumerate(seeded + unseeded):
        context = 1_000_000 if i % 2 == 0 else 262_144
        params = ["max_tokens", "reasoning", "tools", "temperature"]
        if mid in seeded:
            params.append("seed")
        models.append(
            {
                "id": mid,
                "pricing": {"prompt": "0", "completion": "0"},
                "context_length": context,
                "architecture": {"input_modalities": ["text"], "output_modalities": ["text"]},
            }
        )
        endpoints[mid] = {
            "data": {
                "id": mid,
                "endpoints": [
                    {
                        "provider_name": "P",
                        "tag": "p",
                        "quantization": "unknown",
                        "context_length": context,
                        "max_completion_tokens": 8192,
                        "pricing": {"prompt": "0", "completion": "0"},
                        "supported_parameters": params,
                    }
                ],
            }
        }
        catalogue[mid] = {
            "api": "openai-completions",
            "reasoning": False,
            "off_null": False,
            "input": 0.0,
            "output": 0.0,
            "source": "pi-ai 1.3.0",
        }
    return models, endpoints, catalogue


def add_endpoint(
    endpoints: dict[str, Any], mid: str, tag: str, context: int, *, seed: bool
) -> None:
    """A second free endpoint for a synthetic model."""
    first = endpoints[mid]["data"]["endpoints"][0]
    params = [p for p in first["supported_parameters"] if p != "seed"] + (["seed"] if seed else [])
    endpoints[mid]["data"]["endpoints"].append(
        {**first, "tag": tag, "context_length": context, "supported_parameters": params}
    )


def test_the_free_rule_keeps_three_by_context_then_id() -> None:
    models, endpoints, catalogue = synthetic(
        ["a/m1:free", "b/m2:free", "c/m3:free", "d/m4:free"], []
    )
    out = pr.select_free(CONFIG["rule"], models, endpoints, catalogue, R6, "2026-12-01")
    assert [e["model"] for e in out["roster"]] == [
        "openrouter/a/m1:free",
        "openrouter/c/m3:free",
        "openrouter/b/m2:free",
    ]
    assert out["summary"]["free_models_passing_seeded"] == 4
    assert all(e["label"] == "seeded" and e["pooled"] for e in out["roster"])


def test_the_free_rule_keeps_one_model_per_maker() -> None:
    # a/m1 (1M) and a/m3 (1M) share a maker: only a/m1, first by id, is kept.
    models, endpoints, catalogue = synthetic(
        ["a/m1:free", "b/m2:free", "a/m3:free", "c/m4:free"], []
    )
    out = pr.select_free(CONFIG["rule"], models, endpoints, catalogue, R6, "2026-12-01")
    assert [e["model"] for e in out["roster"]] == [
        "openrouter/a/m1:free",
        "openrouter/b/m2:free",
        "openrouter/c/m4:free",
    ]
    assert "openrouter/a/m3:free" in out["summary"]["free_passing_not_kept"]
    assert out["summary"]["free_makers_passing_seeded"] == 3


def test_a_context_tie_goes_to_the_model_with_more_total_parameters() -> None:
    # a/big and a/small share a maker and a context; the id order alone would keep a/big
    # only by chance, so the ids are chosen to put the smaller model first.
    models, endpoints, catalogue = synthetic(["a/a-small:free", "b/x:free", "a/b-big:free"], [])
    sizes = {"a/a-small:free": "org/m-26B-A4B-it", "a/b-big:free": "org/m-31B-it"}
    for m in models:
        if m["id"] in sizes:
            m["hugging_face_id"] = sizes[m["id"]]
    out = pr.select_free(CONFIG["rule"], models, endpoints, catalogue, R6, "2026-12-01")
    kept = [e["model"] for e in out["roster"]]
    assert "openrouter/a/b-big:free" in kept and "openrouter/a/a-small:free" not in kept
    assert pr.total_parameters({"hugging_face_id": "google/gemma-4-26B-A4B-it"}) == 26.0
    assert pr.total_parameters({"hugging_face_id": "google/gemma-4-31B-it"}) == 31.0
    assert pr.total_parameters({"hugging_face_id": None}) is None


def test_the_free_rule_admits_unseeded_only_below_two_seeded_endpoints_and_labels_them() -> None:
    models, endpoints, catalogue = synthetic(["a/s:free"], ["b/u1:free", "c/u2:free", "d/u3:free"])
    out = pr.select_free(CONFIG["rule"], models, endpoints, catalogue, R6, "2026-12-01")
    roster = out["roster"]
    assert [e["seed"] for e in roster] == [True, False, False]
    assert [e["label"] for e in roster] == ["seeded", "unseeded", "unseeded"]
    assert [e["pooled"] for e in roster] == [True, False, False]
    assert out["summary"]["unseeded_admitted"] is True
    for e in roster:
        pr.check_entry(e, out["summary"])
    # Two seeded endpoints of one maker are two seeded endpoints (the lead's answer 4):
    # one per maker keeps only a/s1, and no unseeded model is admitted.
    models, endpoints, catalogue = synthetic(["a/s1:free", "a/s2:free"], ["b/u1:free"])
    out = pr.select_free(CONFIG["rule"], models, endpoints, catalogue, R6, "2026-12-01")
    assert [(e["model"], e["seed"]) for e in out["roster"]] == [("openrouter/a/s1:free", True)]
    assert out["summary"]["free_endpoints_passing_seeded"] == 2
    assert out["summary"]["unseeded_admitted"] is False
    # So are two seeded endpoints of one model.
    models, endpoints, catalogue = synthetic(["a/s1:free"], ["b/u1:free"])
    add_endpoint(endpoints, "a/s1:free", "p2", 262_144, seed=True)
    out = pr.select_free(CONFIG["rule"], models, endpoints, catalogue, R6, "2026-12-01")
    assert [(e["model"], e["seed"]) for e in out["roster"]] == [("openrouter/a/s1:free", True)]
    models, endpoints, catalogue = synthetic(["a/s1:free", "b/s2:free"], ["c/u1:free"])
    out = pr.select_free(CONFIG["rule"], models, endpoints, catalogue, R6, "2026-12-01")
    assert [e["seed"] for e in out["roster"]] == [True, True]
    assert out["summary"]["unseeded_admitted"] is False


def test_a_free_model_outside_pi_ais_catalogue_or_without_tools_is_excluded() -> None:
    models, endpoints, catalogue = synthetic(["a/in:free", "b/out:free", "c/notools:free"], [])
    del catalogue["b/out:free"]
    ep = endpoints["c/notools:free"]["data"]["endpoints"][0]
    ep["supported_parameters"] = [p for p in ep["supported_parameters"] if p != "tools"]
    out = pr.select_free(CONFIG["rule"], models, endpoints, catalogue, R6, "2026-12-01")
    assert [e["model"] for e in out["roster"]] == ["openrouter/a/in:free"]
    excluded = out["summary"]["free_excluded"]
    assert "catalogue" in excluded["b/out:free"]
    assert "tools" in excluded["c/notools:free"]


# -- the rule's branches today's listing does not reach (review PC2-7) ---------


def test_the_unseeded_fallback_keeps_one_model_per_maker() -> None:
    models, endpoints, catalogue = synthetic(["a/s:free"], ["b/u1:free", "b/u2:free", "c/u3:free"])
    out = pr.select_free(CONFIG["rule"], models, endpoints, catalogue, R6, "2026-12-01")
    assert [e["model"] for e in out["roster"]] == [
        "openrouter/a/s:free",
        "openrouter/b/u2:free",
        "openrouter/c/u3:free",
    ]


def test_seed_first_refuses_a_tie_on_price() -> None:
    endpoint = {
        "provider_name": "P",
        "pricing": {"prompt": "0.000001", "completion": "0.000002"},
        "supported_parameters": ["seed"],
    }
    tied = [{**endpoint, "tag": "p/one"}, {**endpoint, "tag": "p/two"}]
    chosen, by, reasons = pr.seed_first(tied, "Maker", ["seed"], R6)
    assert chosen is None and by == ""
    assert reasons == ["a tie on price between p/one and p/two"]
    cheaper = [tied[0], {**tied[1], "pricing": {"prompt": "0.0000005", "completion": "0.000002"}}]
    chosen, by, _ = pr.seed_first(cheaper, "Maker", ["seed"], R6)
    assert chosen is not None and (chosen["tag"], by) == ("p/two", "cheapest seeded")


def test_a_free_model_with_two_endpoints_is_pinned_to_the_longer_context() -> None:
    models, endpoints, catalogue = synthetic(["a/m:free"], [])
    add_endpoint(endpoints, "a/m:free", "p-long", 2_000_000, seed=True)
    out = pr.select_free(CONFIG["rule"], models, endpoints, catalogue, R6, "2026-12-01")
    (entry_,) = out["roster"]
    assert entry_["endpoint"]["tag"] == "p-long"
    assert entry_["context_length"] == 2_000_000


def test_a_free_model_is_never_pinned_to_a_paid_endpoint() -> None:
    # Verification N2: a free model whose longer-context endpoint is paid keeps its free one,
    # and one with only paid endpoints is excluded, never pinned at a price the roster calls free.
    models, endpoints, catalogue = synthetic(["a/m:free", "b/n:free"], [])
    add_endpoint(endpoints, "a/m:free", "paid-long", 2_000_000, seed=True)
    endpoints["a/m:free"]["data"]["endpoints"][-1]["pricing"] = {
        "prompt": "0.000001",
        "completion": "0.000002",
    }
    endpoints["b/n:free"]["data"]["endpoints"][0]["pricing"] = {
        "prompt": "0.000001",
        "completion": "0",
    }
    out = pr.select_free(CONFIG["rule"], models, endpoints, catalogue, R6, "2026-12-01")
    (entry_,) = out["roster"]
    assert entry_["model"] == "openrouter/a/m:free"
    assert entry_["endpoint"]["tag"] == "p"
    assert entry_["price"]["input"] == 0 and entry_["price"]["output"] == 0
    assert out["summary"]["free_excluded"]["b/n:free"] == "no free endpoint listed"


def test_a_roster_with_more_free_models_than_keep_is_refused() -> None:
    (f1,) = [e for e in CONFIG["roster"] if e["slot"] == "F1"]
    four = [{**f1, "slot": f"F{i}", "model": f"openrouter/m{i}/x:free"} for i in range(1, 5)]
    with pytest.raises(ValueError, match="more than 3 free"):
        pr.check_roster(four, CONFIG["summary"], 3)
    pr.check_roster(four[:3], CONFIG["summary"], 3)


def test_a_catalogue_entry_wins_over_a_custom_model_of_the_same_id(tmp_path: Any) -> None:
    custom = json.loads((REPO / CONFIG["rule"]["catalogue"]["custom"]).read_text("utf-8"))
    clash = {**custom["models"][0], "id": "openai/gpt-5.4", "cost": {"input": 9, "output": 9}}
    path = tmp_path / "custom-models.json"
    path.write_text(json.dumps({"models": [*custom["models"], clash]}), encoding="utf-8")
    catalogue = pr.load_catalogue(REPO / CONFIG["rule"]["catalogue"]["path"], path)
    assert catalogue["openai/gpt-5.4"]["source"] == "pi-ai 1.3.0"
    assert (catalogue["openai/gpt-5.4"]["input"], catalogue["openai/gpt-5.4"]["output"]) == (
        2.5,
        15.0,
    )
    assert catalogue["openai/gpt-6.1-terra"]["source"] == "custom-models.json"


# -- one source of the ratios the cap counts: spend-ratios.json (card X22) ------


def spend_entry(e: dict[str, Any]) -> dict[str, Any]:
    """spend-ratios.json's entry for a roster entry's model at its pinned endpoint."""
    model = SPEND.get(e["model"])
    assert model is not None, f"{e['model']}: no entry in spend-ratios.json"
    found = model["endpoints"].get(e["endpoint"]["tag"])
    assert found is not None, f"{e['model']}: no entry at {e['endpoint']['tag']}"
    return dict(found)


def check_no_drift(roster: list[dict[str, Any]]) -> None:
    """Each roster ratio is at most spend-ratios.json's, so the cap never counts less than the
    roster states; a free entry is ratio 0 there; the catalogue prices are the same."""
    for e in roster:
        spend = spend_entry(e)
        catalogue = SPEND[e["model"]]["catalogue"]
        assert catalogue == {k: e["catalogue"][k] for k in ("input", "output", "cache_read")}, e[
            "model"
        ]
        if e["free"]:
            assert e["ratio"] is None
            assert spend["ratio"] == {"input": 0.0, "output": 0.0, "cache_read": 0.0}, e["model"]
            continue
        assert spend["ratio"] is not None, e["model"]
        for part in ("input", "output", "cache_read"):
            mine = e["ratio"][part]
            assert mine is not None, f"{e['model']}: {part}"
            assert mine <= spend["ratio"][part], f"{e['model']}: {part} {mine} above X22's"
            # Card PC10's review: one figure in both files, each rounded up to six decimals.
            assert mine == spend["ratio"][part], f"{e['model']}: {part} {mine} differs from X22's"


def test_each_roster_ratio_is_at_most_spend_ratios_entry() -> None:
    check_no_drift(CONFIG["roster"])
    (m1,) = [e for e in CONFIG["roster"] if e["slot"] == "M1"]
    # Card PC10: M1's price at its pin is the listing's of 2026-12-07 in both files.
    assert spend_entry(m1)["price"] == m1["price"]


def test_the_roster_rounds_a_ratio_up_as_spend_ratios_does() -> None:
    # GLM-5.3 at wafer/us: 0.0697 / 0.11 = 0.6336363..., rounded up, never to nearest.
    assert pr.ratio_up(0.0697, 0.11) == 0.633637
    assert pr.ratio_up(1.4, 6.0) == 0.233334
    assert pr.ratio_up(0.06, 0.016) == 3.75
    (fb,) = [e for e in CONFIG["roster"] if e["slot"] == "M1-fallback"]
    assert fb["ratio"] == spend_entry(fb)["ratio"]


def test_a_roster_ratio_above_spend_ratios_is_caught() -> None:
    (b1,) = [e for e in CONFIG["roster"] if e["slot"] == "B1"]
    drifted = {**b1, "ratio": {**b1["ratio"], "output": 1.5}}
    with pytest.raises(AssertionError, match="above X22"):
        check_no_drift([drifted])
    (f1,) = [e for e in CONFIG["roster"] if e["slot"] == "F1"]
    with pytest.raises(AssertionError, match="no entry"):
        check_no_drift([{**f1, "endpoint": {**f1["endpoint"], "tag": "elsewhere"}}])
