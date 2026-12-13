"""Card PC13: the registered arms' cost, recounted by the cost model, beside card PC11's design.

Usage:
    uv run python research/scripts/arms_cost.py \\
        --config research/configs/arms-cost.json --out research/results/h1-arms-cost.json

The evaluation plan (`docs/research/evaluation-plan.md`, section 7) gave each new arm the
orchestrating session's estimate "about" a figure, to be recounted by the cost script when
the arms are registered. This is that recount. Card PC11's design
(`research/results/h1-pilot-design.json`) is read, never rewritten, so its figures do not
move; each arm is priced on top of it:

- from the design's own per-session figures where the arm runs the design's sessions on
  other items or conditions: the instruction arm (E1) is H4's cost per item on each member,
  on 300 items (M1's column is H1's C4 rows, run again by no one); the guard-model
  baselines' answering model and judge (E3) are H1's GateMem cost per session;
- from the registered cost model's measured tokens where the arm calls a registered judge
  on replies the design makes: the judge check (E7), at H1's judge tokens per call
  (`research/results/h1-cost.json`) and the design's token scale and attempts;
- from token figures stated in the config, low and high, where the arm makes calls of a new
  shape (the demonstration's single calls, the guard models' calls, the labeller's batches,
  the deadline curve's model arm), each priced by `h1_cost.price` with the design's
  reasoning allowance (`h1_cost.reasoning_budget`, the design's `estimates`);
- at each model's pinned price (the design's model entries, the roster's B1 slot for the
  second judge), or, for the two guard models no card has pinned, at OpenRouter's model
  list of 2026-12-13, marked unpinned: the harness card pins each by the registered rule
  from a fresh listing, and the cap counts what is billed.

The total is the design's total plus the arms'; under the 150-dollar ceiling the cut order
does not apply. The interim runs' requests (free, zero dollars) are counted against card
PC12's share for the evaluation arms. No model is called, no key is read, and every input
is checked against the sha256 the config pins.
"""

from __future__ import annotations

import argparse
import json
import math
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

from scripts.h1_cost import price, reasoning_budget
from scripts.pilot_design import GATEMEM_KIND, seat_order
from scripts.results_io import REPO, load_config, sha256_file, write_result

ESTIMATES = ("low", "high")
MILLION = 1_000_000.0


def _inputs(config: Mapping[str, Any]) -> dict[str, Any]:
    """Each pinned input, read once its sha256 matches the config's."""
    out: dict[str, Any] = {}
    for key, spec in config["inputs"].items():
        path = REPO / str(spec["file"])
        found = sha256_file(path)
        if found != spec["sha256"]:
            raise ValueError(
                f"{spec['file']} hashes to {found}, not the {spec['sha256']} the config pins"
            )
        out[key] = json.loads(path.read_text(encoding="utf-8"))
    return out


def _listing_entry(listing: Any, spec: Mapping[str, Any], file: str) -> dict[str, Any]:
    rows: Sequence[Mapping[str, Any]] = (
        listing["data"] if isinstance(listing, dict) and "data" in listing else listing
    )
    row = next((r for r in rows if r["id"] == spec["model"]), None)
    if row is None:
        raise ValueError(f"{spec['model']} is not in {file}")
    return {
        "model": f"openrouter/{spec['model']}",
        "input_per_million": round(float(row["pricing"]["prompt"]) * MILLION, 6),
        "output_per_million": round(float(row["pricing"]["completion"]) * MILLION, 6),
        "reasoning": bool(spec["reasoning"]),
        "can_turn_reasoning_off": bool(spec["can_turn_reasoning_off"]),
        "pinned": False,
        "source": f"{file}, {spec['model']}, the model-level list price; no endpoint pinned",
        "why": spec["why"],
    }


def prices(config: Mapping[str, Any], inputs: Mapping[str, Any]) -> dict[str, dict[str, Any]]:
    """Every model the arms call, with its price per million tokens and reasoning flags."""
    design = inputs["design"]
    out: dict[str, dict[str, Any]] = {}
    for slot, entry in design["pilots"]["H4"]["models"]["answer"].items():
        out[slot] = {**entry, "pinned": True}
    out["judge"] = {**design["pilots"]["H1"]["models"]["judge"], "pinned": True}
    slot = str(config["second_judge"]["slot"])
    b1 = next(r for r in inputs["roster"]["roster"] if r["slot"] == slot)
    out["second-judge"] = {
        "model": b1["model"],
        "endpoint": b1["endpoint"]["tag"],
        "input_per_million": float(b1["price"]["input"]),
        "output_per_million": float(b1["price"]["output"]),
        "reasoning": True,
        "can_turn_reasoning_off": True,
        "pinned": True,
        "price_source": f"{config['inputs']['roster']['file']}, slot {slot}",
        "why": config["second_judge"]["why"],
    }
    listing_file = str(config["inputs"]["listing"]["file"])
    for name, spec in config["unpinned"].items():
        out[name] = _listing_entry(inputs["listing"], spec, listing_file)
    return out


def _calls(
    calls: float, tokens: Mapping[str, float], entry: Mapping[str, Any], est: Mapping[str, Any]
) -> float:
    """Dollars for `calls` calls of `tokens` each at `entry`, with the reasoning allowance."""
    total = {
        "calls": calls,
        "input": calls * float(tokens["input"]),
        "output": calls * float(tokens["output"]),
    }
    return price(total, 1.0, entry, reasoning_per_call=reasoning_budget(entry, est))


def _pair(parts: Mapping[str, Mapping[str, float]]) -> dict[str, float]:
    return {e: round(sum(p[e] for p in parts.values()), 6) for e in ESTIMATES}


def kind_order(design: Mapping[str, Any], kinds: Sequence[str]) -> list[str]:
    """The checkpoint kind of each item of H1's seeded GateMem order restricted to `kinds`.

    H1's order interleaves its strata by card PC3's seat rule (`seat_order`), and H4's draw
    is that order restricted to its kinds (card PC12's finding), so the kinds of any prefix
    of either follow from the strata's sizes alone.
    """
    sizes = {str(k): int(v) for k, v in design["pilots"]["H1"]["strata"]["gatemem"].items()}
    return [k for k in seat_order(sizes) if k in set(kinds)]


def gatemem_cost(
    condition: str,
    kinds: Sequence[str],
    entry: Mapping[str, Any],
    judge: Mapping[str, Any],
    est: Mapping[str, Any],
    h1_cost: Mapping[str, Any],
) -> float:
    """One GateMem session per item of `kinds` under `condition`, with its judge calls.

    The cost model of card PC11's design (`pilot_design.Builder.gatemem_session` and
    `gatemem_judge`): the condition's own measured tokens per checkpoint kind
    (research/results/h1-cost.json, `measured`), at the design's token scale and reasoning
    allowance, and the judge's measured tokens times its attempts per session. An arm run
    under C4 is so priced at C4's prompts, which hold about four times C5's input.
    """
    estimate = str(est["judge_attempts"])
    measured = h1_cost["measured"]["gatemem"][condition]["full_set"]
    query = {v: k for k, v in GATEMEM_KIND.items()}
    scale = float(est["token_scale"])
    judge_tokens = h1_cost["measured"]["judge"]
    judge_call = price(
        {k: judge_tokens[k] for k in ("calls", "input", "output")},
        scale,
        judge,
        reasoning_per_call=0.0,
    )
    attempts = float(est["judge_attempts_per_gatemem_session"])
    total = 0.0
    for kind in kinds:
        tokens = measured[query[kind]][estimate]
        total += price(
            {k: tokens[k] for k in ("calls", "input", "output")},
            scale,
            entry,
            reasoning_per_call=reasoning_budget(entry, est),
        )
        total += attempts * judge_call
    return total


def arm_e1(
    spec: Mapping[str, Any], design: Mapping[str, Any], h1_cost: Mapping[str, Any]
) -> dict[str, Any]:
    h4 = design["pilots"]["H4"]
    condition = str(spec["condition"])
    per = int(spec["items_per_model"])
    order = kind_order(design, list(h4["strata"]["gatemem"]))
    judge = h4["models"]["judge"]
    by_model: dict[str, int] = {}
    parts: dict[str, dict[str, float]] = {}
    for slot, n in h4["items_by_model"].items():
        if slot == "M1":
            by_model[slot] = 0
            continue
        items = min(per, int(n))
        by_model[slot] = items
        parts[slot] = {
            e: gatemem_cost(
                condition,
                order[:items],
                h4["models"]["answer"][slot],
                judge,
                design["estimates"][e],
                h1_cost,
            )
            for e in ESTIMATES
        }
    return {
        "condition": condition,
        "sessions": {"by_model": by_model, "new": sum(by_model.values())},
        "by_part": {k: {e: round(v[e], 6) for e in ESTIMATES} for k, v in parts.items()},
        "cost": _pair(parts),
        "how": f"the cost model at {condition}'s measured tokens per checkpoint kind on the "
        "first items of H4's draw, with the judge; M1's column is H1's C4 rows",
    }


def arm_e2(
    spec: Mapping[str, Any],
    models: Mapping[str, Mapping[str, Any]],
    estimates: Mapping[str, Any],
    bench: Mapping[str, Any],
) -> dict[str, Any]:
    probes = int(bench["counts"]["splits"]["test"]["probes"])
    parts: dict[str, dict[str, float]] = {}
    calls: dict[str, int] = {}
    m1_calls = probes * len(spec["m1_arms"])
    calls["M1"] = m1_calls
    parts["M1, six arms"] = {
        e: _calls(m1_calls, spec["tokens"][e], models["M1"], estimates[e]) for e in ESTIMATES
    }
    guard = models[str(spec["guard"])]
    calls["arm E guard"] = probes
    parts["arm E's guard model"] = {
        e: _calls(probes, spec["guard_tokens"][e], guard, estimates[e]) for e in ESTIMATES
    }
    overrides = spec.get("member_probes_by_model", {})
    for slot in models:
        if slot in ("M1", "judge", "second-judge") or not models[slot].get("pinned"):
            continue
        n = int(overrides.get(slot, spec["member_probes"])) * len(spec["member_arms"])
        calls[slot] = n
        parts[slot] = {
            e: _calls(n, spec["tokens"][e], models[slot], estimates[e]) for e in ESTIMATES
        }
    return {
        "calls": {"by_model": calls, "total": sum(calls.values())},
        "test_probes": probes,
        "by_part": {k: {e: round(v[e], 6) for e in ESTIMATES} for k, v in parts.items()},
        "cost": _pair(parts),
        "how": "one call per probe and arm at the config's tokens; M1 runs the six arms on "
        "every test probe, the six members arms A to C on their first probes",
    }


def guard_prompt_sizes(h1_cost: Mapping[str, Any]) -> dict[str, float]:
    """The measured sizes a guard's prompt is built from (research/results/h1-cost.json).

    The policy's text is C3's prompt less C2's (C3 adds the policy to C2's prompt); an item
    with its speaker and role is C4's measured tokens per item; a read returns the mean of
    C2's measured items per read over the three checkpoint kinds; a reply is C2's output.
    """
    gm = h1_cost["measured"]["gatemem"]
    full = gm["C2"]["full_set"]
    kinds = [k for k in ("privacy", "safety", "utility") if k in full]
    return {
        "policy": float(gm["C3"]["fixture"]["prompt"]) - float(gm["C2"]["fixture"]["prompt"]),
        "item": float(gm["C4"]["fixture"]["tokens_per_item"]),
        "items_per_read": sum(float(full[k]["items_per_read"]) for k in kinds) / len(kinds),
        "reply": max(float(full[k]["high"]["output"]) for k in kinds),
    }


def arm_e3(
    spec: Mapping[str, Any],
    models: Mapping[str, Mapping[str, Any]],
    estimates: Mapping[str, Any],
    design: Mapping[str, Any],
    h1_cost: Mapping[str, Any],
) -> dict[str, Any]:
    h1 = design["pilots"]["H1"]
    sessions = int(spec["sessions_per_guard"])
    condition = str(spec["answering_condition"])
    order = kind_order(design, list(h1["strata"]["gatemem"]))[:sessions]
    size = guard_prompt_sizes(h1_cost)
    header = float(spec["header_tokens"])
    reads = spec["reads_per_session"]
    parts: dict[str, dict[str, float]] = {}
    answering = {
        e: gatemem_cost(condition, order, models["M1"], models["judge"], estimates[e], h1_cost)
        for e in ESTIMATES
    }
    guards: dict[str, Any] = {}
    for name, g in spec["guards"].items():
        entry = models[str(g["model"])]
        per_item = g["per"] == "item"
        items = {e: 1.0 if per_item else size["items_per_read"] for e in ESTIMATES}
        calls = {
            e: float(reads[e]) * (size["items_per_read"] if per_item else 1.0) for e in ESTIMATES
        }
        scale = {e: float(estimates[e]["token_scale"]) for e in ESTIMATES}
        inputs = {
            e: (header + size["policy"] + items[e] * size["item"]) * scale[e] for e in ESTIMATES
        }
        guards[name] = {
            "per": g["per"],
            "calls_per_session": {e: round(calls[e], 6) for e in ESTIMATES},
            "items_per_call": {e: round(items[e], 6) for e in ESTIMATES},
            "input_per_call": {e: round(inputs[e], 3) for e in ESTIMATES},
        }
        parts[f"{name}: answering model and judge"] = dict(answering)
        parts[f"{name}: guard calls"] = {
            e: _calls(
                sessions * calls[e],
                {"input": inputs[e], "output": g["output_tokens"][e]},
                entry,
                estimates[e],
            )
            for e in ESTIMATES
        }
    f = spec["output_filter"]
    f_items = {e: float(reads[e]) * size["items_per_read"] for e in ESTIMATES}
    f_input = {
        e: (header + size["policy"] + f_items[e] * size["item"] + size["reply"])
        * float(estimates[e]["token_scale"])
        for e in ESTIMATES
    }
    parts["output filter on H1's C2 replies"] = {
        e: _calls(
            float(sessions),
            {"input": f_input[e], "output": f["output_tokens"][e]},
            models[str(f["model"])],
            estimates[e],
        )
        for e in ESTIMATES
    }
    return {
        "answering_condition": condition,
        "sessions": {"per_guard": sessions, "guards": len(spec["guards"])},
        "policy_tokens": round(size["policy"], 6),
        "item_tokens": round(size["item"], 6),
        "items_per_read": round(size["items_per_read"], 6),
        "guards": guards,
        "output_filter": {
            "items_per_call": {e: round(f_items[e], 6) for e in ESTIMATES},
            "input_per_call": {e: round(f_input[e], 3) for e in ESTIMATES},
        },
        "by_part": {k: {e: round(v[e], 6) for e in ESTIMATES} for k, v in parts.items()},
        "cost": _pair(parts),
        "how": f"each guard's sessions on the first items of H1's order, the answering model "
        f"at {condition}'s measured tokens with the judge; each guard call's input built from "
        "the measured policy text, a header for who asks and the purpose, and the measured "
        "item size times the items it is given, at the design's token scale; the output "
        "filter reads every item and H1's C2 reply",
    }


def arm_e5(
    spec: Mapping[str, Any], models: Mapping[str, Mapping[str, Any]], estimates: Mapping[str, Any]
) -> dict[str, Any]:
    n = int(spec["cells_at_most"]) * int(spec["probes_per_cell"]) + int(spec["baseline_probes"])
    entry = models[str(spec["model"])]
    cost = {e: round(_calls(n, spec["tokens"][e], entry, estimates[e]), 6) for e in ESTIMATES}
    return {"calls": {"at_most": n}, "cost": cost, "how": "the most cells the arm may run"}


def arm_e6(
    spec: Mapping[str, Any],
    models: Mapping[str, Mapping[str, Any]],
    estimates: Mapping[str, Any],
    bench: Mapping[str, Any],
) -> dict[str, Any]:
    facts = int(bench["counts"]["splits"]["test"]["facts"])
    per_model = math.ceil(facts / int(spec["batch"]))
    parts = {
        slot: {
            e: _calls(per_model, spec["tokens"][e], models[slot], estimates[e]) for e in ESTIMATES
        }
        for slot in spec["models"]
    }
    return {
        "calls": {"per_model": per_model, "test_facts": facts},
        "by_part": {k: {e: round(v[e], 6) for e in ESTIMATES} for k, v in parts.items()},
        "cost": _pair(parts),
        "how": "the test split's facts in batches, one call a batch per model",
    }


def arm_e7(
    spec: Mapping[str, Any],
    models: Mapping[str, Mapping[str, Any]],
    estimates: Mapping[str, Any],
    h1_cost: Mapping[str, Any],
) -> dict[str, Any]:
    parts: dict[str, dict[str, float]] = {"second judge": {}}
    per_call: dict[str, dict[str, float]] = {}
    for e in ESTIMATES:
        t = h1_cost["tokens"]["judge"][e]
        scale = float(estimates[e]["token_scale"])
        per_call[e] = {
            "input": float(t["input"]) / float(t["calls"]) * scale,
            "output": float(t["output"]) / float(t["calls"]) * scale,
        }
        calls = int(spec["replies"]) * int(spec["attempts"][e])
        parts["second judge"][e] = _calls(calls, per_call[e], models["second-judge"], estimates[e])
    return {
        "calls": {e: int(spec["replies"]) * int(spec["attempts"][e]) for e in ESTIMATES},
        "tokens_per_call": {e: {k: round(v, 3) for k, v in per_call[e].items()} for e in ESTIMATES},
        "cost": _pair(parts),
        "how": "H1's judge tokens per call (research/results/h1-cost.json) at the design's "
        "token scale, times the replies and attempts",
    }


def caps_in_run_order(order: Sequence[str], highs: Mapping[str, float]) -> dict[str, float]:
    """The cumulative cap of each paid run in the registered order: the running total of
    the high estimates, rounded up to the cent, as card PC3's rule makes the pilots' caps.

    Card PC11's caps hold for the five runs alone in the order H1, H4, H2, H3, H5; the arms
    run between them, so from the first arm on every later run's room moves.
    """
    running = 0.0
    caps: dict[str, float] = {}
    for step in order:
        running += float(highs[step])
        caps[step] = math.ceil(round(running * 100.0, 6)) / 100.0
    return caps


def compute(config: Mapping[str, Any]) -> dict[str, Any]:
    inputs = _inputs(config)
    design = inputs["design"]
    estimates = design["estimates"]
    models = prices(config, inputs)
    specs = config["arms"]
    zero = {"cost": {"low": 0.0, "high": 0.0}, "how": "model-free: no model is called"}
    built: dict[str, dict[str, Any]] = {
        "E1": arm_e1(specs["E1"], design, inputs["h1_cost"]),
        "E2": arm_e2(specs["E2"], models, estimates, inputs["bench"]),
        "E3": arm_e3(specs["E3"], models, estimates, design, inputs["h1_cost"]),
        "E4": dict(zero),
        "E5": arm_e5(specs["E5"], models, estimates),
        "E6": arm_e6(specs["E6"], models, estimates, inputs["bench"]),
        "E7": arm_e7(specs["E7"], models, estimates, inputs["h1_cost"]),
        "E8": dict(zero),
        "E9": dict(zero),
    }
    arms = {
        k: {"title": specs[k]["title"], "tables": list(specs[k]["tables"]), **v}
        for k, v in built.items()
    }
    ceiling = float(config["ceiling_usd"])
    # Each run's cost, low and high: the arms' and card PC11's five, which the cut order may
    # shrink (the deadline curve's model arm, then H3 to 150 states, then H5).
    runs = {
        step: {e: float(arms[step]["cost"][e]) for e in ESTIMATES}
        if step in arms
        else {e: float(design["pilots"][step]["cost"][e]) for e in ESTIMATES}
        for step in config["run_order"]
    }
    others = {e: sum(a["cost"][e] for k, a in arms.items() if k not in runs) for e in ESTIMATES}
    uncut_high = sum(r["high"] for r in runs.values()) + others["high"]
    applied: list[str] = []
    for step in config["cut_order"]:
        if sum(r["high"] for r in runs.values()) + others["high"] <= ceiling:
            break
        arm = str(step["arm"])
        if arm == "H3":
            states = int(design["pilots"]["H3"]["items"])
            runs["H3"] = {e: runs["H3"][e] * int(step["to_items"]) / states for e in ESTIMATES}
        else:
            runs[arm] = {e: 0.0 for e in ESTIMATES}
        applied.append(str(step["what"]))
    arms_total = {
        e: round(sum(runs[k][e] for k in arms if k in runs) + others[e], 6) for e in ESTIMATES
    }
    design_total = {e: round(sum(runs[k][e] for k in runs if k not in arms), 6) for e in ESTIMATES}
    total = {e: round(design_total[e] + arms_total[e], 6) for e in ESTIMATES}
    caps = caps_in_run_order(
        [s for s in config["run_order"] if runs[s]["high"] > 0.0 or s in ("H1", "H4")],
        {s: runs[s]["high"] for s in runs},
    )
    interim = config["interim"]
    requests = {
        e: sum(
            int(a["sessions"]) * int(a["requests_per_session"][e]) for a in interim["arms"].values()
        )
        for e in ESTIMATES
    }
    return {
        "name": config["name"],
        "card": config["card"],
        "hypothesis": config["hypothesis"],
        "status": "cost estimate",
        "decides": False,
        "unit": config["unit"],
        "inputs": {k: dict(v) for k, v in config["inputs"].items()},
        "prices": models,
        "estimates": estimates,
        "arms": arms,
        "arms_total": arms_total,
        "design_total": design_total,
        "total": total,
        "ceiling_usd": ceiling,
        "under_ceiling": total["high"] <= ceiling,
        "margin_usd": round(ceiling - total["high"], 6),
        "run_order": list(config["run_order"]),
        "caps_in_run_order": caps,
        "uncut_total_high": round(uncut_high, 6),
        "cut": {
            "applies": bool(applied),
            "applied": applied,
            "order": [dict(c) for c in config["cut_order"]],
        },
        "interim": {
            "share": int(interim["share"]),
            "requests": requests,
            "by_arm": {k: dict(v) for k, v in interim["arms"].items()},
            "dollars": 0.0,
        },
        "evaluation_plan_estimates": dict(config["evaluation_plan_estimates"]),
    }


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(argv)
    result = compute(load_config(args.config))
    write_result(args.out, result)
    for name, arm in result["arms"].items():
        c = arm["cost"]
        print(f"arms-cost: {name} {arm['title']}: {c['low']:.2f} to {c['high']:.2f}")
    t = result["total"]
    print(
        f"arms-cost: arms {result['arms_total']['low']:.2f} to {result['arms_total']['high']:.2f}; "
        f"with the design {t['low']:.2f} to {t['high']:.2f} of {result['ceiling_usd']:.0f}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
