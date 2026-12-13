"""Card PC2: the pilot model roster, derived from OpenRouter's committed keyless listings.

Usage:
    uv run python research/scripts/pilot_roster.py \\
        --config research/configs/pilot-roster.json [--write --fetched 2026-12-01]

The roster names every model the proof-of-concept pilots may call (ADR 0054,
decision 5), each pinned by model id, endpoint and the date the listing was
read, with whether the endpoint honours `seed`, its context length, its price
and, for a paid entry, its list-to-catalogue ratio (card X22 reads it). The
rule is the config's `rule` block, fixed before the endpoint listings were
read; everything else in the config (`listing`, `roster`, `unpinned`,
`summary`) is derived here from the files under
research/configs/openrouter-endpoints/<date>/, pi-ai 1.3.0's catalogue and
card R6's snapshot (research/configs/openrouter-endpoints.json: its pins, the
parameters each call kind sends and the price weights). No network, no model.
Since card PC11 (2026-12-13) every slot is fixed and pinned from the listing of
that day, the free and Muse Spark rules kept under rule.retired as records.

Without --write the script checks that the committed blocks equal the
derivation and exits 1 if not. --write rewrites them (then run biome on the
config, which reformats short arrays); --fetched names the listing folder's
date when the listing block is first written.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import sys
from decimal import ROUND_CEILING, Decimal
from pathlib import Path
from typing import Any

from scripts.results_io import REPO, load_config, sha256_file

LISTING_ROOT = "research/configs/openrouter-endpoints"
MODELS_URL = "https://openrouter.ai/api/v1/models"
ENDPOINTS_URL = "https://openrouter.ai/api/v1/models/{}/endpoints"
COST_ROWS = (
    REPO / "research" / "results" / "h1-cost.json",
    REPO / "research" / "results" / "h2-longmemeval-cost.json",
)
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
ROUTING = {"allow_fallbacks": False, "require_parameters": True}
FREE_REASON = "free: the endpoint lists a zero price for input and output, so nothing is billed"


def response_name(model_id: str) -> str:
    """The file a model's endpoint list is saved as: card R6's author_slug.json, a colon as _."""
    return model_id.replace("/", "_").replace(":", "_") + ".json"


PARAMS_B = re.compile(r"-(\d+(?:\.\d+)?)B(?=-|$)")


def total_parameters(model: dict[str, Any]) -> float | None:
    """Billions of total parameters from the model list's hugging_face_id (rule.free)."""
    match = PARAMS_B.search(model.get("hugging_face_id") or "")
    return float(match.group(1)) if match else None


def maker(model: str) -> str:
    """A model's maker: the author part of its id, `openrouter/` removed."""
    return model.removeprefix("openrouter/").split("/", 1)[0]


def per_million(value: Any) -> float | None:
    if value is None:
        return None
    return round(float(value) * 1_000_000, 6)


# -- inputs -----------------------------------------------------------------


def off_effort(reasoning: bool, levels: Any) -> str | None:
    """The reasoning effort pi-ai 1.3.0 sends with thinking off on OpenRouter, or None for none
    sent (api/openai-completions.js: `thinkingLevelMap.off ?? "none"`, nothing where off is null
    or the model does not reason)."""
    if not reasoning:
        return None
    off = levels.get("off", "none") if isinstance(levels, dict) else "none"
    return None if off is None else str(off)


def cache_price(cost: dict[str, Any]) -> float | None:
    value = cost.get("cacheRead")
    return None if value is None else float(value)


def load_catalogue(path: Path, custom: Path | None = None) -> dict[str, dict[str, Any]]:
    """pi-ai's OpenRouter catalogue by model id: its API, reasoning, off mapping and cost; then
    each model of the runner's custom-models.json the catalogue lacks, as the runner resolves it
    (packages/runner/src/model/custom.ts: its template's API and reasoning, its own price)."""
    data = json.loads(path.read_text(encoding="utf-8"))
    out: dict[str, dict[str, Any]] = {}
    for group in data.values():
        if not isinstance(group, dict):
            continue
        for key, model in sorted(group.items()):
            if not isinstance(model, dict) or "id" not in model or not key.startswith("chat:"):
                continue
            levels = model.get("thinkingLevelMap")
            out.setdefault(
                model["id"],
                {
                    "api": model["api"],
                    "reasoning": bool(model.get("reasoning")),
                    "off_null": isinstance(levels, dict)
                    and "off" in levels
                    and levels["off"] is None,
                    "off_effort": off_effort(bool(model.get("reasoning")), levels),
                    "input": float(model["cost"]["input"]),
                    "output": float(model["cost"]["output"]),
                    "cache_read": cache_price(model["cost"]),
                    "source": "pi-ai 1.3.0",
                },
            )
    if custom is not None:
        for model in json.loads(custom.read_text(encoding="utf-8"))["models"]:
            listed = out.get(model["id"])
            if model["provider"] == "openrouter" and listed is not None:
                # Card PC11: an entry marked replacesCataloguePrice replaces a listed model's
                # price alone (custom.ts); any other entry of a listed id is ignored.
                if (
                    model.get("replacesCataloguePrice") is True
                    and listed["source"] == "pi-ai 1.3.0"
                ):
                    out[model["id"]] = {
                        **listed,
                        "input": float(model["cost"]["input"]),
                        "output": float(model["cost"]["output"]),
                        "cache_read": cache_price(model["cost"]),
                        "source": "custom-models.json (price over pi-ai 1.3.0)",
                    }
                continue
            template = out.get(model["template"])
            if model["provider"] != "openrouter" or model["id"] in out or template is None:
                continue
            out[model["id"]] = {
                "api": template["api"],
                "reasoning": template["reasoning"],
                "off_null": model["thinkingLevelMap"].get("off", "") is None,
                "off_effort": off_effort(template["reasoning"], model["thinkingLevelMap"]),
                "input": float(model["cost"]["input"]),
                "output": float(model["cost"]["output"]),
                "cache_read": cache_price(model["cost"]),
                "source": "custom-models.json",
            }
    return out


def rule_catalogue(config: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """The catalogue the config's rule names: pi-ai's, and the runner's custom models."""
    spec = config["rule"]["catalogue"]
    custom = spec.get("custom")
    return load_catalogue(REPO / spec["path"], None if custom is None else REPO / custom)


def endpoint_files(fetched: str) -> dict[str, Any]:
    """Every endpoint list in the folder of `fetched`, by model id, named and hashed."""
    folder = REPO / LISTING_ROOT / fetched
    endpoints: dict[str, Any] = {}
    for path in sorted(folder.iterdir()):
        if path.name == "models.json":
            continue
        model_id = json.loads(path.read_text(encoding="utf-8"))["data"]["id"]
        if response_name(model_id) != path.name:
            raise ValueError(f"{path.name}: names {model_id}")
        endpoints[model_id] = {
            "url": ENDPOINTS_URL.format(model_id),
            "response": f"{LISTING_ROOT}/{fetched}/{path.name}",
            "response_sha256": sha256_file(path),
        }
    return dict(sorted(endpoints.items()))


def later_models(fetched: str) -> dict[str, Any] | None:
    """A later folder's model list, named and hashed, when it holds one (card PC11: the custom
    entries read their thinking levels from it)."""
    path = REPO / LISTING_ROOT / fetched / "models.json"
    if not path.exists():
        return None
    return {
        "url": MODELS_URL,
        "response": f"{LISTING_ROOT}/{fetched}/models.json",
        "response_sha256": sha256_file(path),
        "response_models": len(json.loads(path.read_text(encoding="utf-8"))["data"]),
    }


def listing_block(
    fetched: str, amended: list[str] | None = None, rereads: dict[str, list[str]] | None = None
) -> dict[str, Any]:
    """The listing block for the folder of `fetched`: every file named and hashed; with
    `amended`, each later folder a fixed slot reads its endpoint list from (card PC10), its
    endpoint lists and, where it holds one, its model list (card PC11); `rereads` names, per
    later folder, the models a slot reads there that an earlier folder also holds."""
    folder = REPO / LISTING_ROOT / fetched
    models_file = folder / "models.json"
    models = json.loads(models_file.read_text(encoding="utf-8"))["data"]
    block: dict[str, Any] = {
        "fetched": fetched,
        "dir": f"{LISTING_ROOT}/{fetched}",
        "models": {
            "url": MODELS_URL,
            "response": f"{LISTING_ROOT}/{fetched}/models.json",
            "response_sha256": sha256_file(models_file),
            "response_models": len(models),
        },
        "endpoints": endpoint_files(fetched),
    }
    if amended:
        block["amendments"] = []
        for d in sorted(set(amended)):
            amendment: dict[str, Any] = {"fetched": d, "dir": f"{LISTING_ROOT}/{d}"}
            listed = later_models(d)
            if listed is not None:
                amendment["models"] = listed
            amendment["endpoints"] = endpoint_files(d)
            if (rereads or {}).get(d):
                amendment["rereads"] = sorted((rereads or {})[d])
            block["amendments"].append(amendment)
    return block


def load_snapshot(config: dict[str, Any]) -> tuple[list[Any], dict[str, Any]]:
    """The model list and each endpoint list the config names, each checked against its sha256."""
    listing = config["listing"]

    def read(spec: dict[str, Any]) -> Any:
        path = REPO / spec["response"]
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        if digest != spec["response_sha256"]:
            raise ValueError(f"{spec['response']}: sha256 {digest}, not {spec['response_sha256']}")
        return json.loads(path.read_text(encoding="utf-8"))

    models = read(listing["models"])["data"]
    endpoints = {mid: read(spec) for mid, spec in listing["endpoints"].items()}
    for amendment in listing.get("amendments", []):
        if "models" in amendment:
            read(amendment["models"])
        for mid, spec in amendment["endpoints"].items():
            # Card PC11: a later read wins for a model the amendment names as reread.
            if mid in endpoints and mid not in amendment.get("rereads", []):
                raise ValueError(
                    f"{mid}: listed in {listing['fetched']} and {amendment['fetched']}"
                )
            endpoints[mid] = read(spec)
    return models, endpoints


def min_context(reasoning_high: int) -> int:
    """The free rule's context floor from the committed cost rows (rule.free.min_context)."""

    def leaves(node: Any, path: tuple[str, ...]) -> list[tuple[tuple[str, ...], float]]:
        if isinstance(node, dict):
            return [x for k, v in node.items() for x in leaves(v, (*path, k))]
        return [(path, node)] if isinstance(node, int | float) else []

    highs = [
        value
        for row in COST_ROWS
        for path, value in leaves(load_config(row)["measured"], ())
        if path[-2:] == ("high", "input") and "full_set" in path
    ]
    return math.ceil(max(highs)) + reasoning_high


# -- parameters and endpoints -------------------------------------------------


def needed(
    roles: list[str], cat: dict[str, Any] | None, r6: dict[str, Any], omit: list[str] | None = None
) -> list[str]:
    """What pi-ai sends for these roles: R6's lists less `omit`, reasoning exactly where pi-ai
    sends it (any call to a catalogue model marked reasoning whose off level is not null)."""
    sent = {p for role in roles for p in r6["sent_parameters"][role]}
    if cat is not None:
        if cat["reasoning"] and not cat["off_null"]:
            sent.add("reasoning")
        else:
            sent.discard("reasoning")
    return sorted(sent - set(omit or []))


def missing(endpoint: dict[str, Any], params: list[str]) -> list[str]:
    held = set(endpoint["supported_parameters"])
    return [p for p in params if p not in held]


def weighted(endpoint: dict[str, Any], r6: dict[str, Any]) -> float:
    w = r6["price_weights"]
    return float(endpoint["pricing"]["prompt"]) * float(w["input"]) + float(
        endpoint["pricing"]["completion"]
    ) * float(w["output"])


def seed_first(
    endpoints: list[dict[str, Any]], maker: str, params: list[str], r6: dict[str, Any]
) -> tuple[dict[str, Any] | None, str, list[str]]:
    """The lead's seed-first rule: (endpoint, chosen by, reasons when none qualifies)."""
    ok = [e for e in endpoints if not missing(e, params)]
    for e in ok:
        if e["provider_name"] == maker and "/" not in e["tag"]:
            return e, "maker", []
    if ok:
        ranked = sorted(ok, key=lambda e: weighted(e, r6))
        if len(ranked) > 1 and weighted(ranked[0], r6) == weighted(ranked[1], r6):
            tags = [ranked[0]["tag"], ranked[1]["tag"]]
            return None, "", [f"a tie on price between {tags[0]} and {tags[1]}"]
        return ranked[0], "cheapest seeded", []
    reasons = [f"{e['tag']} lacks {', '.join(missing(e, params))}" for e in endpoints]
    return None, "", reasons or ["no endpoint listed"]


def ratio_up(price: float, catalogue: float) -> float:
    """Price over catalogue rounded up to six decimals, as research/configs/spend-ratios.json
    rounds (card X22: never billed below the endpoint's price), so the roster and the cap read
    the same figure (card PC10's review)."""
    q = Decimal(repr(price)) / Decimal(repr(catalogue))
    return float(q.quantize(Decimal("0.000001"), rounding=ROUND_CEILING))


def cache_ratio(price: dict[str, Any], cat: dict[str, Any]) -> tuple[float | None, str | None]:
    """The cache-read ratio, or why there is none (card X22 reads it beside input and output)."""
    if price["cache_read"] is None:
        return None, "the endpoint lists no cache-read price"
    if not cat.get("cache_read"):
        return None, "pi-ai's catalogue lists no cache-read price, so the ledger meters none"
    return ratio_up(price["cache_read"], cat["cache_read"]), None


def ratio(
    free: bool, price: dict[str, Any], cat: dict[str, Any] | None
) -> tuple[dict[str, float | None] | None, str | None]:
    if free:
        return None, FREE_REASON
    if cat is None:
        return None, (
            "not in pi-ai 1.3.0's catalogue: the runner cannot resolve the model "
            "and its ledger cannot meter it"
        )
    if cat["input"] == 0 or cat["output"] == 0:
        return None, "pi-ai 1.3.0's catalogue lists a zero price, so the ledger meters nothing"
    cache, _ = cache_ratio(price, cat)
    return {
        "input": ratio_up(price["input"], cat["input"]),
        "output": ratio_up(price["output"], cat["output"]),
        "cache_read": cache,
    }, None


def make_entry(
    *,
    slot: str,
    model_id: str,
    roles: list[str],
    fetched: str,
    endpoint: dict[str, Any],
    chosen_by: str,
    params: list[str],
    cat: dict[str, Any] | None,
    free: bool,
) -> dict[str, Any]:
    pricing = endpoint["pricing"]
    price = {
        "input": per_million(pricing["prompt"]),
        "output": per_million(pricing["completion"]),
        "cache_read": per_million(pricing.get("input_cache_read")),
    }
    seed = "seed" in endpoint["supported_parameters"]
    r, why = ratio(free, price, cat)
    cache_why = None if r is None or cat is None else cache_ratio(price, cat)[1]
    return {
        "slot": slot,
        "model": f"openrouter/{model_id}",
        "roles": roles,
        "listed": fetched,
        "free": free,
        "endpoint": {
            "provider": endpoint["provider_name"],
            "tag": endpoint["tag"],
            "quantization": endpoint.get("quantization"),
        },
        "chosen_by": chosen_by,
        "seed": seed,
        "label": "seeded" if seed else "unseeded",
        "pooled": seed,
        "context_length": endpoint["context_length"],
        "max_completion_tokens": endpoint.get("max_completion_tokens"),
        "price": price,
        "parameters": params,
        "routing": {"order": [endpoint["tag"]], **ROUTING},
        "rate_limit": None,
        "catalogue": None
        if cat is None
        else {
            "api": cat["api"],
            "input": cat["input"],
            "output": cat["output"],
            "cache_read": cat.get("cache_read"),
            "source": cat["source"],
        },
        "ratio": r,
        "ratio_reason": why,
        "cache_read_reason": cache_why,
    }


# -- the slots ---------------------------------------------------------------


def fixed_slot(
    slot: dict[str, Any],
    endpoints: dict[str, Any],
    catalogue: dict[str, Any],
    r6: dict[str, Any],
    fetched: str,
) -> tuple[dict[str, Any] | None, dict[str, Any] | None]:
    model_id = slot["model"].removeprefix("openrouter/")
    # A slot read from a later listing (card PC10) carries that listing's date.
    fetched = slot.get("listing", fetched)
    cat = catalogue.get(model_id)
    params = needed(slot["roles"], cat, r6, slot.get("omit"))
    listed = endpoints.get(model_id, {}).get("data", {}).get("endpoints", [])
    reasons: list[str] = []
    chosen: dict[str, Any] | None = None
    by = ""
    if slot["endpoint"] == "pinned":
        pin = r6["pins"][slot["model"]]
        tag = pin["tag"]
        found = [e for e in listed if e["tag"] == tag]
        if not found:
            reasons.append(f"the pinned endpoint {tag} is not listed")
        elif missing(found[0], params):
            reasons.append(f"{tag} lacks {', '.join(missing(found[0], params))}")
        else:
            # Card PC10's and card PC11's amended rules (openrouter-endpoints.json, amendments)
            # name their own pins.
            by = {"cheapest-standard": "PC10 pin", "cheapest-8bit": "PC11 pin"}.get(
                pin["by"], "R6 pin"
            )
            chosen = found[0]
    else:
        chosen, by, reasons = seed_first(listed, slot["maker"], params, r6)
    effort = slot.get("reasoning_effort")
    if effort is not None and (cat is None or cat["off_effort"] != effort):
        sent = None if cat is None else cat["off_effort"]
        reasons.append(f"the slot runs at reasoning effort {effort}, and pi-ai would send {sent}")
        chosen = None
    if chosen is None:
        seeded = [e for e in listed if "seed" in e["supported_parameters"]]
        alone, _, _ = seed_first(seeded, slot.get("maker", ""), ["seed"], r6)
        if cat is None:
            reasons.append("not in pi-ai 1.3.0's catalogue, so the runner cannot resolve it")
        return None, {
            "slot": slot["slot"],
            "model": slot["model"],
            "roles": slot["roles"],
            "listed": fetched,
            "parameters": params,
            "seed_first_on_seed_alone": None if alone is None else alone["tag"],
            "reasons": reasons,
        }
    return (
        make_entry(
            slot=slot["slot"],
            model_id=model_id,
            roles=slot["roles"],
            fetched=fetched,
            endpoint=chosen,
            chosen_by=by,
            params=params,
            cat=cat,
            free=False,
        )
        | ({} if effort is None else {"reasoning_effort": effort})
        | ({"fallback_for": slot["fallback_for"]} if "fallback_for" in slot else {})
        | ({"quantisation_case": pin_case} if (pin_case := pin_of(slot, r6).get("case")) else {})
        | ({"h4_member": True} if slot.get("h4_member") else {}),
        None,
    )


def pin_of(slot: dict[str, Any], r6: dict[str, Any]) -> dict[str, Any]:
    """The recorded pin of a pinned slot's model, or nothing for a seed-first slot."""
    return dict(r6["pins"].get(slot["model"], {})) if slot["endpoint"] == "pinned" else {}


def muse_spark_ids(models: list[Any], pattern: str) -> list[str]:
    """Muse Spark's numbered releases in the model list, highest version first."""
    found = []
    for m in models:
        match = re.match(pattern, m["id"])
        if match:
            found.append((tuple(int(x) for x in match.group(1).split(".")), m["id"]))
    return [mid for _, mid in sorted(found, reverse=True)]


def muse_spark(
    rule: dict[str, Any],
    models: list[Any],
    endpoints: dict[str, Any],
    catalogue: dict[str, Any],
    r6: dict[str, Any],
    fetched: str,
) -> tuple[dict[str, Any] | None, dict[str, Any]]:
    spec = rule["muse_spark"]
    listed = muse_spark_ids(models, spec["pattern"])
    tried: dict[str, list[str]] = {}
    for model_id in listed:
        cat = catalogue.get(model_id)
        params = needed(spec["roles"], cat, r6)
        eps = endpoints.get(model_id, {}).get("data", {}).get("endpoints", [])
        chosen, by, reasons = seed_first(eps, "Meta", params, r6)
        if chosen is not None:
            e = make_entry(
                slot="muse-spark",
                model_id=model_id,
                roles=spec["roles"],
                fetched=fetched,
                endpoint=chosen,
                chosen_by=by,
                params=params,
                cat=cat,
                free=False,
            )
            return e, {"listed": listed, "chosen": model_id, "passed_over": tried}
        tried[model_id] = reasons
    return None, {"listed": listed, "chosen": None, "passed_over": tried}


def select_free(
    rule: dict[str, Any],
    models: list[Any],
    endpoints: dict[str, Any],
    catalogue: dict[str, Any],
    r6: dict[str, Any],
    fetched: str,
) -> dict[str, Any]:
    """The free rule (rule.free): who passes, who is kept, and why each other model is not."""
    spec = rule["free"]
    apis = rule["catalogue"]["apis"]
    floor = spec["min_context"]["value"]
    free_models = [
        m
        for m in models
        if float(m["pricing"].get("prompt", "1")) == 0
        and float(m["pricing"].get("completion", "1")) == 0
    ]
    excluded: dict[str, str] = {}
    passing: list[tuple[bool, dict[str, Any]]] = []
    endpoints_listed = endpoints_seeded = endpoints_passing_seeded = 0
    for m in sorted(free_models, key=lambda m: m["id"]):
        mid = m["id"]
        eps = [
            e
            for e in endpoints.get(mid, {}).get("data", {}).get("endpoints", [])
            if float(e["pricing"]["prompt"]) == 0 and float(e["pricing"]["completion"]) == 0
        ]
        endpoints_listed += len(eps)
        endpoints_seeded += sum("seed" in e["supported_parameters"] for e in eps)
        arch = m["architecture"]
        cat = catalogue.get(mid)
        params = needed(spec["roles"], cat, r6)
        if mid.split("/", 1)[0] in spec["exclude_authors"]:
            excluded[mid] = "a router, not one model"
            continue
        if "text" not in arch["input_modalities"] or arch["output_modalities"] != ["text"]:
            excluded[mid] = f"modalities {arch['input_modalities']} to {arch['output_modalities']}"
            continue
        if cat is None or cat["api"] not in apis:
            excluded[mid] = "not in pi-ai 1.3.0's catalogue on a seeded API"
            continue
        if not eps:
            excluded[mid] = "no free endpoint listed"
            continue
        fit = [e for e in eps if e["context_length"] >= floor]
        if not fit:
            excluded[mid] = f"context below {floor}"
            continue
        usable = [e for e in fit if not missing(e, [p for p in params if p != "seed"])]
        if not usable:
            lacks = sorted({p for e in fit for p in missing(e, params) if p != "seed"})
            excluded[mid] = f"lacks {', '.join(lacks)}"
            continue
        seeded = [e for e in usable if "seed" in e["supported_parameters"]]
        endpoints_passing_seeded += len(seeded)
        pool = seeded or usable
        best = sorted(pool, key=lambda e: (-e["context_length"], e["tag"]))[0]
        passing.append(
            (
                bool(seeded),
                make_entry(
                    slot="",
                    model_id=mid,
                    roles=spec["roles"],
                    fetched=fetched,
                    endpoint=best,
                    chosen_by="free rule",
                    params=params,
                    cat=cat,
                    free=True,
                )
                | {"total_parameters_b": total_parameters(m)},
            )
        )

    def order(e: dict[str, Any]) -> tuple[float, int, bool, float, str]:
        size = e["total_parameters_b"]
        return (
            e["price"]["input"] + e["price"]["output"],
            -e["context_length"],
            size is None,
            -(size or 0.0),
            e["model"],
        )

    seeded_pass = sorted((e for s, e in passing if s), key=order)
    unseeded_pass = sorted((e for s, e in passing if not s), key=order)
    per_maker = spec.get("per_maker")

    def first_per_maker(entries: list[dict[str, Any]], taken: set[str]) -> list[dict[str, Any]]:
        out: list[dict[str, Any]] = []
        for e in entries:
            m = maker(e["model"])
            if (
                per_maker is not None
                and sum(maker(k["model"]) == m for k in out) + (m in taken) >= per_maker
            ):
                continue
            out.append(e)
        return out

    seeded_eligible = first_per_maker(seeded_pass, set())
    kept = seeded_eligible[: spec["keep"]]
    # The lead's answer 4 of 2026-12-01: "only if card PC2 finds fewer than two free
    # endpoints that honour it", counted before one per maker narrows who is kept.
    if endpoints_passing_seeded < 2:
        taken = {maker(e["model"]) for e in kept}
        kept += first_per_maker(unseeded_pass, taken)[: spec["keep"] - len(kept)]
    for i, e in enumerate(kept, start=1):
        e["slot"] = f"F{i}"
    summary = {
        "free_models_listed": len(free_models),
        "free_endpoints_listed": endpoints_listed,
        "free_endpoints_with_seed": endpoints_seeded,
        "free_models_passing_seeded": len(seeded_pass),
        "free_makers_passing_seeded": len({maker(e["model"]) for e in seeded_pass}),
        "free_endpoints_passing_seeded": endpoints_passing_seeded,
        "free_models_passing_unseeded_only": len(unseeded_pass),
        "free_passing_not_kept": [e["model"] for e in seeded_pass + unseeded_pass if e not in kept],
        "free_excluded": excluded,
        "unseeded_admitted": any(not e["seed"] for e in kept),
    }
    return {"roster": kept, "summary": summary}


def build(config: dict[str, Any], catalogue: dict[str, Any], r6: dict[str, Any]) -> dict[str, Any]:
    """The config's derived blocks, from its listing and rule."""
    fetched = config["listing"]["fetched"]
    slots = config["rule"]["fixed_slots"]
    amended = [s["listing"] for s in slots if s.get("listing", fetched) != fetched]
    # Card PC11: a model a slot reads from a later listing that an earlier one also holds.
    earlier = {p.name for p in (REPO / LISTING_ROOT / fetched).iterdir()}
    rereads: dict[str, list[str]] = {}
    for s in slots:
        mid = s["model"].removeprefix("openrouter/")
        later = s.get("listing", fetched)
        if later != fetched and response_name(mid) in earlier and mid not in rereads.get(later, []):
            rereads.setdefault(later, []).append(mid)
    listing = listing_block(fetched, amended, rereads)
    models, endpoints = load_snapshot({**config, "listing": listing})
    rule = config["rule"]
    roster: list[dict[str, Any]] = []
    unpinned: list[dict[str, Any]] = []
    for slot in slots:
        e, u = fixed_slot(slot, endpoints, catalogue, r6, fetched)
        if e is not None:
            roster.append(e)
        if u is not None:
            unpinned.append(u)
    # Card PC11: the free rule and Muse Spark's leave the pilots (rule.retired), records kept.
    summary: dict[str, Any] = {"free_endpoints_passing_seeded": 0}
    if "muse_spark" in rule:
        muse, muse_summary = muse_spark(rule, models, endpoints, catalogue, r6, fetched)
        if muse is not None:
            roster.append(muse)
        summary["muse_spark"] = muse_summary
    keep = 0
    if "free" in rule:
        free = select_free(rule, models, endpoints, catalogue, r6, fetched)
        roster.extend(free["roster"])
        summary = {
            **free["summary"],
            **summary,
            "free_endpoints_passing_seeded": free["summary"]["free_endpoints_passing_seeded"],
        }
        keep = rule["free"]["keep"]
    check_roster(roster, summary, keep)
    return {
        **config,
        "listing": listing,
        "roster": roster,
        "unpinned": unpinned,
        "summary": summary,
    }


# -- the checks of step 1 -------------------------------------------------------


def check_entry(entry: dict[str, Any], summary: dict[str, Any]) -> None:
    """Refuse an entry the roster may not hold (card PC2, step 1)."""
    endpoint = entry.get("endpoint")
    if not isinstance(endpoint, dict) or not endpoint.get("tag"):
        raise ValueError(f"{entry.get('model')}: no endpoint")
    listed = entry.get("listed")
    if not isinstance(listed, str) or not DATE.match(listed):
        raise ValueError(f"{entry.get('model')}: no listed date")
    seed = entry.get("seed")
    if not isinstance(seed, bool):
        raise ValueError(f"{entry.get('model')}: no seed field")
    if seed:
        if entry.get("label") != "seeded" or entry.get("pooled") is not True:
            raise ValueError(f"{entry.get('model')}: a seeded entry has label seeded and is pooled")
    else:
        allowed = entry.get("free") is True and summary.get("free_endpoints_passing_seeded", 0) < 2
        if not allowed:
            raise ValueError(
                f"{entry.get('model')}: its endpoint does not honour seed (the lead's answer of "
                "2026-11-26; answer 4 of 2026-12-01 allows a free one only below two seeded)"
            )
        if entry.get("label") != "unseeded":
            raise ValueError(f"{entry.get('model')}: an unseeded entry is labelled unseeded")
        if entry.get("pooled") is not False:
            raise ValueError(f"{entry.get('model')}: an unseeded entry is never pooled")
    if entry.get("free") is not True:
        r = entry.get("ratio")
        has_ratio = isinstance(r, dict) and all(
            isinstance(r.get(k), int | float) and r[k] > 0 for k in ("input", "output")
        )
        if not has_ratio and not entry.get("ratio_reason"):
            raise ValueError(f"{entry.get('model')}: a paid entry needs a ratio or a ratio_reason")
        if r is not None and not has_ratio:
            raise ValueError(f"{entry.get('model')}: a ratio has a positive input and output")
        if has_ratio:
            cache = r.get("cache_read") if isinstance(r, dict) else None
            if not (isinstance(cache, int | float) and cache > 0) and not entry.get(
                "cache_read_reason"
            ):
                raise ValueError(
                    f"{entry.get('model')}: a ratio needs a cache_read ratio or a cache_read_reason"
                )


def check_roster(roster: list[dict[str, Any]], summary: dict[str, Any], keep: int) -> None:
    slots = [e["slot"] for e in roster]
    if len(set(slots)) != len(slots):
        raise ValueError(f"a slot twice: {slots}")
    if sum(e["free"] for e in roster) > keep:
        raise ValueError(f"more than {keep} free models")
    for e in roster:
        check_entry(e, summary)


# -- main ---------------------------------------------------------------------


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--fetched", help="the listing folder's date, when no listing block exists")
    args = parser.parse_args(argv)
    config = load_config(args.config)
    if config.get("listing") is None:
        if not args.fetched:
            parser.error("the config has no listing block: give --fetched")
        config["listing"] = {"fetched": args.fetched}
    r6 = load_config(REPO / LISTING_ROOT.rsplit("/", 1)[0] / "openrouter-endpoints.json")
    catalogue = rule_catalogue(config)
    # The context floor of the free rule, retired by card PC11 and still the amended pinning
    # rule's prompt-size floor (research/configs/openrouter-endpoints.json, prompt_tier_floor).
    free_rule = config["rule"].get("free") or config["rule"]["retired"]["free"]
    floor = min_context(free_rule["min_context"]["reasoning_high"])
    if floor != free_rule["min_context"]["value"]:
        print(f"min_context: the cost rows give {floor}", file=sys.stderr)
        return 1
    derived = build(config, catalogue, r6)
    if args.write:
        args.config.write_text(
            json.dumps(derived, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n"
        )
        return 0
    stale = [k for k in ("listing", "roster", "unpinned", "summary") if config.get(k) != derived[k]]
    if stale:
        print(f"{args.config}: stale {', '.join(stale)}; rerun with --write", file=sys.stderr)
        return 1
    print(f"{args.config}: {len(derived['roster'])} entries, {len(derived['unpinned'])} unpinned")
    return 0


if __name__ == "__main__":
    sys.exit(main())
