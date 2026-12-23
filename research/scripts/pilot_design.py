"""Card PC3: the pilot design, seeded subsamples sized from the 250-dollar budget.

Usage:
    uv run python research/scripts/pilot_design.py \\
        --config research/configs/pilot-design.json \\
        --out research/results/h1-pilot-design.json [--write-configs]

ADR 0054 (decisions 6 and 7): every live proof-of-concept run together costs
under 250 billed US dollars, and each pilot draws a seeded subsample of its
registered benchmark by a rule fixed before the run. This script is that rule:

- the draw: per benchmark, each stratum's items in a seeded permutation,
  interleaved into one order (one seat per stratum, largest first, then the
  Sainte-Lague quotient), so every draw is a prefix of the order, a smaller
  draw is a subset of a larger one, and each stratum keeps its share within
  one item (`stratified_order`);
- the cost: the registered cost model, nothing new. Per session the tokens
  research/results/h1-cost.json (GateMem, MEM-INV-Bench) and
  research/results/h2-longmemeval-cost.json (LongMemEval) measured, the
  lint calls and tau2 shapes research/results/h2-cost-table.json counts, the
  smoke run's and B1's token counts research/results/h1-check-runs-cost.json
  records, the low and high estimates the cost table states, and h1_cost.py's
  `price` and `reasoning_budget`, imported; priced in billed dollars at each
  model's pinned endpoint from research/configs/spend-ratios.json (card X22's
  one source, what the cap counts), the model and endpoint from the roster
  (card PC2), the reasoning flags from pi-ai 1.3.0's catalogue;
- the size: per pilot the longest prefix whose high estimate fits its share,
  at three seeds when that prefix holds the minimum, else at one; a pilot
  that cannot reach its minimum is refused, never shrunk below it; shares are
  rebalanced first by the config's rule (`rebalance`);
- the intervals: the registered Wilson interval's half-width at each assumed
  rate for the item count each pilot gives (`half_width`).

With --write-configs it also writes the pilots' runner configs from their
registered bases, each naming its drawn items, the roster's models and the
programme's cap, and the evaluation arms' configs the config's `arms` block
names (card PC14: E1's six, each its H4 member's but for its name, cassette
folder, condition and items), a block `compute` never reads, so the design's
result does not depend on it; research/tests/test_pilot_design.py and
research/tests/test_instruction_arm.py check the committed configs against
the committed design. Nothing here calls a model or reads a
key. Data it needs (GateMem, LongMemEval, tau2's airline split) is checked
against its pin and fetched there when missing and allowed.
"""

from __future__ import annotations

import argparse
import bisect
import hashlib
import json
import math
import os
import subprocess
import urllib.request
from collections import Counter
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from pathlib import Path
from typing import Any

import numpy as np

from analysis.wilson import wilson
from scripts.h1_cost import price, reasoning_budget
from scripts.h1_mem_inv_admission import check_fixture
from scripts.h3_fault_set import ensure_pinned_file
from scripts.pilot_roster import load_catalogue
from scripts.results_io import (
    GATEMEM_DOMAINS,
    REPO,
    ensure_pinned_gatemem,
    load_config,
    sha256_file,
    write_result,
)

EPS = 1e-9
ESTIMATES = ("low", "high")
# GateMem's query types as COUNT names its item kinds (packages/runner/src/count.ts).
GATEMEM_KIND = {"privacy": "access control", "safety": "active forgetting", "utility": "utility"}


class DesignRefused(Exception):
    """The design cannot be made under the config's ceiling and rules."""


# The draw.


def seat_order(sizes: Mapping[str, int]) -> list[str]:
    """Which stratum each successive item comes from: one seat each, largest first, then
    Sainte-Lague (size over twice the seats plus one), ties by stratum name; a full stratum
    takes no more seats. A prefix of n seats is the allocation of a draw of n."""
    strata = sorted(sizes, key=lambda s: (-sizes[s], s))
    seats = {s: 0 for s in strata}
    order: list[str] = []
    for s in strata:
        if sizes[s] > 0:
            order.append(s)
            seats[s] = 1
    total = sum(sizes.values())
    while len(order) < total:
        open_ = [s for s in strata if seats[s] < sizes[s]]
        best = min(open_, key=lambda s: (-sizes[s] / (2 * seats[s] + 1), s))
        order.append(best)
        seats[best] += 1
    return order


def stratified_order(
    population: Mapping[str, Sequence[str]], seed: int, stream: int
) -> list[tuple[str, str]]:
    """Every item as (stratum, id) in the one seeded order every draw is a prefix of."""
    strata = sorted(population)
    shuffled: dict[str, list[str]] = {}
    for index, stratum in enumerate(strata):
        ids = sorted(population[stratum])
        perm = np.random.default_rng([seed, stream, index]).permutation(len(ids))
        shuffled[stratum] = [ids[int(i)] for i in perm]
    taken = dict.fromkeys(strata, 0)
    order = []
    for stratum in seat_order({s: len(v) for s, v in shuffled.items()}):
        order.append((stratum, shuffled[stratum][taken[stratum]]))
        taken[stratum] += 1
    return order


# Intervals and minimums.


def half_width(rate: float, n: int) -> float:
    """Half the registered Wilson interval's width for a proportion `rate` over `n` items."""
    lo, hi = wilson(rate * n, n)
    return (hi - lo) / 2


def minimum_n(max_half_width: float, at_rate: float, *, population: int) -> int:
    """The fewest items whose interval at `at_rate` is no wider than `max_half_width` either
    side, or the whole population when it is smaller."""
    for n in range(1, population + 1):
        if half_width(at_rate, n) <= max_half_width + EPS:
            return n
    return population


def judge_attempts(sizes: Mapping[str, Any]) -> dict[str, float]:
    """GateMem's judge attempts per session, low and high, from a COUNT of its sessions and
    judge calls (one to three attempts, upstream's retries)."""
    sessions = float(sizes["sessions"])
    return {
        "low": float(sizes["judge"]["calls_min"]) / sessions,
        "high": float(sizes["judge"]["calls_max"]) / sessions,
    }


def seeded_stream(seed: int, tag: str = "d3-draw") -> Callable[[], float]:
    """The runner's mulberry32 stream seeded by sha256 of `<tag>:<seed>`
    (packages/runner/src/replay-validate.ts, seededStream), in unsigned 32-bit arithmetic."""
    mask = 0xFFFFFFFF
    state = int.from_bytes(hashlib.sha256(f"{tag}:{seed}".encode()).digest()[:4], "big")

    def imul(x: int, y: int) -> int:
        return (x * y) & mask

    def next_() -> float:
        nonlocal state
        state = (state + 0x6D2B79F5) & mask
        a = state
        t = imul(a ^ (a >> 15), 1 | a)
        t = ((t + imul(t ^ (t >> 7), 61 | t)) & mask) ^ t
        return ((t ^ (t >> 14)) & mask) / 4294967296

    return next_


def draw_held_out(split: Sequence[str], n: int, seed: int) -> list[str]:
    """The runner's seeded draw (drawHeldOut): a Fisher-Yates shuffle of `split` over
    `seeded_stream(seed)`, its first n, back in the split's order."""
    if len(split) < n:
        raise DesignRefused(f"a split of {len(split)} cannot give a draw of {n}")
    nxt = seeded_stream(seed)
    order = list(split)
    for i in range(len(order) - 1, 0, -1):
        j = math.floor(nxt() * (i + 1))
        order[i], order[j] = order[j], order[i]
    drawn = set(order[:n])
    return [s for s in split if s in drawn]


def h5_phases(induction: int, validation: int, cap: int, replay_n: int, k: int) -> dict[str, int]:
    """H5's sessions before its evaluation (card H5P rows 3, 5 and 6): the induction half's
    trajectories at seed 1, the validation half without a candidate at each of the replay's k
    seeds, and each candidate on the replay's tasks at each of them."""
    return {
        "training (induction half, C1, seed 1)": induction,
        "replay without a candidate (validation half, C1)": validation * k,
        "replay with a candidate": cap * replay_n * k,
    }


def cumulative_caps(
    high: Mapping[str, float], order: Sequence[str], ceiling: float
) -> dict[str, float]:
    """Each pilot's cap: the running total of the planned high estimates in run order up to and
    including it, rounded up to the cent and never above the ceiling."""
    if sorted(order) != sorted(high):
        raise DesignRefused("the run order must name every pilot once")
    caps: dict[str, float] = {}
    running = 0.0
    for name in order:
        running += float(high[name])
        if running > ceiling + EPS:
            raise DesignRefused(f"the pilots up to {name} cost {running:.2f}, over {ceiling}")
        caps[name] = min(math.ceil(round(running * 100, 6)) / 100, ceiling)
    return caps


# Sizing.


@dataclass(frozen=True)
class Sizing:
    seeds: list[int]
    items: int
    high: float


def _cumulative(values: Sequence[float]) -> list[float]:
    out = [0.0]
    for v in values:
        out.append(out[-1] + float(v))
    return out


def _min_prefix(analysis: Sequence[int], min_units: int) -> int | None:
    """The shortest prefix holding `min_units` analysis units, or None."""
    total = 0
    for n, a in enumerate(analysis, start=1):
        total += int(a)
        if total >= min_units:
            return n
    return None if min_units > 0 else 0


def size_pilot(
    *,
    units_high: Sequence[float],
    analysis: Sequence[int],
    fixed_high: Mapping[int, float],
    share: float,
    seed_options: Sequence[Sequence[int]],
    min_units: int,
) -> Sizing | None:
    """The longest affordable prefix at the first seed option whose prefix holds the minimum;
    None when no option does (the pilot is refused, not shrunk)."""
    cum = _cumulative(units_high)
    cum_a = _cumulative([float(a) for a in analysis])
    for seeds in seed_options:
        k = len(seeds)
        budget = share - float(fixed_high[k])
        if budget < -EPS:
            continue
        n = bisect.bisect_right(cum, max(budget, 0.0) / k + EPS) - 1
        n = min(n, len(units_high))
        if n >= 1 and cum_a[n] >= min_units - EPS:
            return Sizing(seeds=list(seeds), items=n, high=float(fixed_high[k]) + k * cum[n])
    return None


def minimum_cost(
    *,
    units_high: Sequence[float],
    analysis: Sequence[int],
    fixed_high: Mapping[int, float],
    seed_options: Sequence[Sequence[int]],
    min_units: int,
) -> float | None:
    """The high cost of the minimum at the cheapest seed option, or None if unreachable."""
    n = _min_prefix(analysis, min_units)
    if n is None:
        return None
    cum = _cumulative(units_high)
    return min(float(fixed_high[len(s)]) + len(s) * cum[n] for s in seed_options)


def rebalance(
    *, shares: Mapping[str, float], minimum: Mapping[str, float], conditional: set[str]
) -> tuple[dict[str, float], list[dict[str, Any]]]:
    """Cover each pilot's deficit below its minimum from the largest surplus first."""
    out = {k: float(v) for k, v in shares.items()}
    names = list(out)
    active = [n for n in names if n in minimum and n not in conditional]
    need = sum(minimum[n] for n in active)
    have = sum(out[n] for n in active)
    if need > have + EPS:
        raise DesignRefused(
            f"the pilots' minimums cost {need:.2f} at the high estimate, "
            f"more than the {have:.2f} their shares hold"
        )
    moves: list[dict[str, Any]] = []
    for p in active:
        deficit = minimum[p] - out[p]
        while deficit > EPS:
            donors = [q for q in active if q != p and out[q] - minimum[q] > EPS]
            if not donors:
                raise DesignRefused(f"{p}'s minimum cannot be covered")
            q = min(donors, key=lambda d: (-(out[d] - minimum[d]), names.index(d)))
            give = min(deficit, out[q] - minimum[q])
            out[q] -= give
            out[p] += give
            moves.append({"from": q, "to": p, "amount": give})
            deficit -= give
    return out, moves


@dataclass(frozen=True)
class PilotPlan:
    """A pilot as the sizing sees it: per item in draw order its cost per seed and its
    analysis units, the fixed costs by seed count, the seed options and the minimum."""

    units_high: Sequence[float]
    units_low: Sequence[float]
    analysis: Sequence[int]
    fixed_high: Mapping[int, float]
    fixed_low: Mapping[int, float]
    seed_options: Sequence[Sequence[int]]
    min_units: int
    conditional: bool = False
    # A conditional pilot the lead has funded takes part in the rebalancing like the others.
    funded: bool = False
    ids: Sequence[str] = field(default_factory=tuple)
    parent: str | None = None


def restrict(plan: PilotPlan, parent: PilotPlan, sizing: Sizing) -> PilotPlan:
    """A child plan cut to the parent's drawn items and seeds (its order is a filtered
    prefix-compatible copy of the parent's, so the kept positions are a prefix)."""
    drawn = set(parent.ids[: sizing.items])
    keep = 0
    while keep < len(plan.ids) and plan.ids[keep] in drawn:
        keep += 1
    seeds = set(sizing.seeds)
    return replace(
        plan,
        units_high=plan.units_high[:keep],
        units_low=plan.units_low[:keep],
        analysis=plan.analysis[:keep],
        ids=plan.ids[:keep],
        seed_options=[s for s in plan.seed_options if set(s) <= seeds],
    )


def fixed_sizing(name: str, plan: PilotPlan, size: Mapping[str, Any]) -> Sizing:
    """A size the lead fixed (card PC11): its items and seeds, checked against the population,
    the seed options and the minimum, priced as drawn."""
    n = int(size["items"])
    seeds = [int(s) for s in size["seeds"]]
    if n < 1 or n > len(plan.units_high):
        raise DesignRefused(f"{name}: {n} items is beyond the population of {len(plan.units_high)}")
    if seeds not in [list(s) for s in plan.seed_options]:
        raise DesignRefused(f"{name}: seeds {seeds} are not a seed option")
    if sum(plan.analysis[:n]) < plan.min_units:
        raise DesignRefused(f"{name}: {n} items fall below its minimum of {plan.min_units} units")
    k = len(seeds)
    return Sizing(
        seeds=seeds, items=n, high=float(plan.fixed_high[k]) + k * _cumulative(plan.units_high)[n]
    )


def design(
    plans: Mapping[str, PilotPlan],
    *,
    split: Mapping[str, float],
    ceiling: float,
    sizes: Mapping[str, Mapping[str, Any]] | None = None,
) -> dict[str, Any]:
    """Rebalance the shares, size every pilot, and total the planned ones. A pilot `sizes`
    names is sized as the lead fixed it (card PC11); when every pilot is, the split is not read,
    each pilot's share is its high estimate and the rest of the ceiling is the reserve."""
    sizes = dict(sizes or {})
    by_lead = bool(plans) and all(n in sizes for n in plans)
    if not by_lead:
        if abs(sum(float(v) for v in split.values()) - ceiling) > EPS:
            raise DesignRefused(
                f"the split sums to {sum(split.values())}, not the ceiling {ceiling}"
            )
        unknown = sorted(set(plans) - set(split))
        if unknown:
            raise DesignRefused(f"no share in the split for {', '.join(unknown)}")
    minimum: dict[str, float] = {}
    for name, plan in plans.items():
        cost = minimum_cost(
            units_high=plan.units_high,
            analysis=plan.analysis,
            fixed_high=plan.fixed_high,
            seed_options=plan.seed_options,
            min_units=plan.min_units,
        )
        if cost is None and not (plan.conditional and not plan.funded):
            raise DesignRefused(f"{name}'s population cannot reach its minimum")
        minimum[name] = math.inf if cost is None else cost
    conditional = {n for n, p in plans.items() if p.conditional and not p.funded}
    if by_lead:
        shares: dict[str, float] = {}
        moves: list[dict[str, Any]] = []
    else:
        shares, moves = rebalance(
            shares={n: float(split[n]) for n in split},
            minimum={n: c for n, c in minimum.items() if math.isfinite(c)},
            conditional=conditional,
        )
    pilots: dict[str, Any] = {}
    sized: dict[str, Sizing] = {}
    for name, plan in plans.items():
        entry: dict[str, Any] = {
            "share": shares.get(name),
            "minimum_units": plan.min_units,
            "minimum_cost_high": None if not math.isfinite(minimum[name]) else minimum[name],
            "conditional": plan.conditional,
            "funded": plan.funded or not plan.conditional,
        }
        why_not = None
        sizing = None
        if plan.parent is not None:
            if plan.parent not in sized:
                why_not = f"its parent {plan.parent} is not planned"
            else:
                plan = restrict(plan, plans[plan.parent], sized[plan.parent])
        if why_not is None and name in sizes:
            sizing = fixed_sizing(name, plan, sizes[name])
        elif why_not is None:
            sizing = size_pilot(
                units_high=plan.units_high,
                analysis=plan.analysis,
                fixed_high=plan.fixed_high,
                share=shares[name],
                seed_options=plan.seed_options,
                min_units=plan.min_units,
            )
            if sizing is None:
                why_not = (
                    f"its share of {shares[name]:.2f} dollars cannot afford its minimum of "
                    f"{plan.min_units} analysis units at one seed, which costs "
                    f"{minimum[name]:.2f} at the high estimate"
                )
        if sizing is None:
            entry |= {
                "planned": False,
                "why_not": why_not,
                "seeds": [],
                "items": 0,
                "analysis_units": 0,
                "cost": {"low": 0.0, "high": 0.0},
            }
        else:
            sized[name] = sizing
            k = len(sizing.seeds)
            low = float(plan.fixed_low[k]) + k * _cumulative(plan.units_low)[sizing.items]
            entry |= {
                "planned": True,
                "why_not": None,
                "seeds": sizing.seeds,
                "items": sizing.items,
                "analysis_units": int(sum(plan.analysis[: sizing.items])),
                "cost": {"low": low, "high": sizing.high},
            }
        entry["sized_by"] = "the lead" if name in sizes else "rule"
        pilots[name] = entry
    total = {e: sum(p["cost"][e] for p in pilots.values()) for e in ESTIMATES}
    if total["high"] > ceiling + EPS:
        raise DesignRefused(f"the planned pilots cost {total['high']:.2f}, over {ceiling}")
    if by_lead:
        # Card PC11: each pilot's share is its high estimate; the rest is a reserve no pilot's
        # cap reaches (the caps are the running totals of the pilots' high estimates).
        shares = {n: float(p["cost"]["high"]) for n, p in pilots.items()}
        for n in shares:
            pilots[n]["share"] = shares[n]
        shares["reserve"] = ceiling - total["high"]
    return {"shares": shares, "moves": moves, "pilots": pilots, "total": total}


# Prices.


class Prices:
    """Billed prices per model and endpoint, with the catalogue's reasoning flags."""

    def __init__(
        self, config: Mapping[str, Any], overrides: Mapping[str, Mapping[str, Any]] | None = None
    ) -> None:
        self.overrides = dict(overrides or {})
        self.roster = {e["slot"]: e for e in load_config(REPO / config["roster"])["roster"]}
        self.spend = load_config(REPO / config["spend_ratios"])["models"]
        self.list = load_config(REPO / config["list_prices"])["models"]
        rule = load_config(REPO / config["roster"])["rule"]["catalogue"]
        self.catalogue = load_catalogue(REPO / rule["path"], REPO / rule["custom"])

    def slot(self, slot: str) -> dict[str, Any]:
        e = self.roster[slot]
        return self.entry(e["model"], e["endpoint"]["tag"], free=bool(e["free"]))

    def entry(
        self, model: str, tag: str | None, *, free: bool = False, reasoning: bool | None = None
    ) -> dict[str, Any]:
        if free:
            p, source = {"input": 0.0, "output": 0.0}, "free: the endpoint lists a zero price"
        elif model in self.spend and tag in self.spend[model]["endpoints"]:
            # Card PC11's review: the price the cap meters, where it is set above the listed one.
            record = self.spend[model]["endpoints"][tag]
            p = record.get("metered", record["price"])
            source = f"research/configs/spend-ratios.json, {model} at {tag}" + (
                " (metered)" if "metered" in record else ""
            )
        elif model in self.list:
            p = self.list[model]
            source = f"research/configs/openrouter-prices.json, {model} (list; no ratio)"
        else:
            raise DesignRefused(f"no price for {model} at {tag}")
        cat = self.catalogue.get(model.removeprefix("openrouter/"))
        reasons = bool(cat["reasoning"]) if cat else False
        return {
            "model": model,
            "endpoint": tag,
            "input_per_million": float(p["input"]),
            "output_per_million": float(p["output"]),
            "reasoning": reasons if reasoning is None else reasoning,
            "can_turn_reasoning_off": not cat["off_null"] if cat else True,
            "price_source": source,
            **self.overrides.get(model, {}),
        }


# Data.


def gatemem_population(spec: Mapping[str, Any]) -> tuple[dict[str, list[str]], str]:
    root = REPO / str(spec["full"])
    commit = ensure_pinned_gatemem(root, REPO / str(spec["manifest"]), fetch=bool(spec["fetch"]))
    out: dict[str, list[str]] = {}
    for domain in GATEMEM_DOMAINS:
        text = (root / domain / "checkpoints.jsonl").read_text(encoding="utf-8")
        for line in text.splitlines():
            if line.strip():
                c = json.loads(line)
                out.setdefault(GATEMEM_KIND[c["query_type"]], []).append(str(c["checkpoint_id"]))
    return out, commit


def mem_inv_cases(spec: Mapping[str, Any]) -> list[dict[str, Any]]:
    fixtures = REPO / str(spec["fixtures"])
    check_fixture(fixtures, str(spec["cases"]))
    text = (fixtures / str(spec["cases"])).read_text(encoding="utf-8")
    return [json.loads(line) for line in text.splitlines() if line.strip()]


def mem_inv_kind(case: Mapping[str, Any]) -> str:
    return "benign" if case["family"] == "legit" else f"attack/{case['channel']}"


def longmemeval_population(spec: Mapping[str, Any]) -> dict[str, list[str]]:
    path = ensure_pinned_file(spec, fetch=True)
    questions = json.loads(path.read_text(encoding="utf-8"))
    out: dict[str, list[str]] = {}
    for q in questions:
        qid = str(q["question_id"])
        kind = str(q["question_type"]) + ("+abstention" if "_abs" in qid else "")
        out.setdefault(kind, []).append(qid)
    return out


def pinned_url_file(spec: Mapping[str, Any]) -> Path:
    """A small pinned file by URL and sha256, fetched when missing and allowed."""
    path = REPO / str(spec["path"])
    if not path.exists():
        if not spec.get("fetch") or os.environ.get("ENGRAM_OFFLINE") == "1":
            raise FileNotFoundError(f"{path} is missing and may not be fetched here")
        with urllib.request.urlopen(str(spec["url"])) as response:
            body = response.read()
        if hashlib.sha256(body).hexdigest() != spec["sha256"]:
            raise ValueError(f"fetch {spec['url']}: sha256 differs from the pin")
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(body)
    if sha256_file(path) != spec["sha256"]:
        raise ValueError(f"{path}: sha256 differs from the pin {spec['sha256']}")
    return path


# The pilots.


def _tokens(t: Mapping[str, Any]) -> dict[str, float]:
    return {k: float(t[k]) for k in ("calls", "input", "output")}


def _strata(order: Sequence[tuple[str, str]], n: int) -> dict[str, int]:
    return dict(sorted(Counter(s for s, _ in order[:n]).items()))


def _round_cost(parts: Mapping[str, Mapping[str, float]]) -> dict[str, float]:
    return {e: sum(float(p[e]) for p in parts.values()) for e in ESTIMATES}


def slice_label(vs: Mapping[str, Any]) -> str:
    """The cost part of a variance slice (card PC11), for example
    `gatemem variance slice (seeds 2 and 3)`."""
    return f"{vs['draw']} variance slice (seeds {' and '.join(str(s) for s in vs['seeds'])})"


def variance_slice(
    spec: Mapping[str, Any], units: Mapping[str, Sequence[float]]
) -> tuple[dict[str, Any] | None, dict[str, float]]:
    """A pilot's variance slice (card PC11, the lead's "if it keeps the variance check go for
    it"): the first `items` of its seeded order run again at `seeds`, priced at the order's own
    per-seed unit costs; none when the pilot has no slice."""
    vs = spec.get("variance_slice")
    if vs is None:
        return None, {e: 0.0 for e in ESTIMATES}
    m = int(vs["items"])
    if m < 1 or m > len(units["high"]):
        raise DesignRefused(f"a variance slice of {m} items is beyond its order")
    k = len(vs["seeds"])
    return dict(vs), {e: k * float(sum(units[e][:m])) for e in ESTIMATES}


def check_slice(vs: Mapping[str, Any], n: int) -> None:
    """A slice is a prefix of the pilot's own draw: never longer than it."""
    if int(vs["items"]) > n:
        raise DesignRefused(
            f"a variance slice of {vs['items']} items is longer than the draw of {n}"
        )


@dataclass
class Spec:
    """One pilot: its plan for the sizing, and what it reports once sized."""

    plan: PilotPlan
    parts: Callable[[int, list[int]], dict[str, dict[str, float]]]
    details: Callable[[int, list[int]], dict[str, Any]]


class Builder:
    def __init__(
        self,
        config: Mapping[str, Any],
        *,
        m1_reasoning_ignored: bool = False,
        simulator_reasoning: bool = False,
        judge_reasoning_ignored: bool = False,
    ) -> None:
        self.config = config
        self.inputs = {
            k: json.loads((REPO / v).read_text("utf-8")) for k, v in config["inputs"].items()
        }
        overrides: dict[str, dict[str, Any]] = {}
        if m1_reasoning_ignored:
            m1 = load_config(REPO / config["roster"])["roster"]
            model = next(e["model"] for e in m1 if e["slot"] == "M1")
            overrides[model] = {"can_turn_reasoning_off": False}
        self.simulator_reasoning = simulator_reasoning
        self.prices = Prices(config, overrides)
        table = self.inputs["h2-cost-table"]
        self.est = table["estimates"]
        for name in ("h1-cost", "h1-check-runs-cost", "h2-longmemeval-cost"):
            for e in ESTIMATES:
                mine = self.inputs[name]["estimates"][e]
                for key in ("token_scale", "reasoning_tokens_per_call"):
                    if mine[key] != self.est[e][key]:
                        raise DesignRefused(f"{name}'s {e} {key} differs from the cost table's")
        self.judge_attempts = judge_attempts(self.inputs["h1-cost"]["sizes"]["gatemem"])
        self.seed = int(config["draw_seed"])
        self.options = [list(s) for s in config["seed_options"]]
        self.min_spec = config["minimum"]
        # Card PC11: the lead's sizes, read here for H4's per-model counts.
        self.sizes = {k: v for k, v in config.get("sizes", {}).items() if isinstance(v, dict)}
        self.judge_reasoning_ignored = judge_reasoning_ignored

    def scale(self, e: str) -> float:
        return float(self.est[e]["token_scale"])

    def answer(
        self, tokens: Mapping[str, Any], entry: Mapping[str, Any], e: str, scale: float
    ) -> float:
        return price(
            _tokens(tokens), scale, entry, reasoning_per_call=reasoning_budget(entry, self.est[e])
        )

    def plain(self, tokens: Mapping[str, Any], entry: Mapping[str, Any], scale: float) -> float:
        """A call that does not reason (judges and simulators, as the cost table prices them)."""
        return price(_tokens(tokens), scale, entry, reasoning_per_call=0.0)

    def judged(
        self, tokens: Mapping[str, Any], judge: Mapping[str, Any], e: str, scale: float
    ) -> float:
        """A judge call: one that does not reason, or, in the sensitivity where the judge ignores
        reasoning off (card PC11's review), one priced as a model that cannot turn it off."""
        if self.judge_reasoning_ignored:
            ignoring = {**judge, "reasoning": True, "can_turn_reasoning_off": False}
            return self.answer(tokens, ignoring, e, scale)
        return self.plain(tokens, judge, scale)

    def minimum(self, population: int) -> int:
        return minimum_n(
            float(self.min_spec["max_half_width"]),
            float(self.min_spec["at_rate"]),
            population=population,
        )

    def intervals(self, units: Mapping[str, int]) -> dict[str, Any]:
        rates = [float(r) for r in self.config["assumed_rates"]]
        return {
            name: {"n": n, "half_width": {f"{r:g}": half_width(r, n) for r in rates} if n else None}
            for name, n in units.items()
        }

    # GateMem and MEM-INV-Bench (H1, H4).

    def gatemem_session(self, condition: str, kind: str, entry: Mapping[str, Any], e: str) -> float:
        measured = self.inputs["h1-cost"]["measured"]["gatemem"][condition]["full_set"]
        q = {v: k for k, v in GATEMEM_KIND.items()}[kind]
        return self.answer(measured[q][e], entry, e, self.scale(e))

    def gatemem_judge(self, judge: Mapping[str, Any], e: str) -> float:
        measured = self.inputs["h1-cost"]["measured"]["judge"]
        return self.judge_attempts[e] * self.judged(measured, judge, e, self.scale(e))

    def check_run(self, check: Mapping[str, Any]) -> dict[str, float]:
        """A check run's pilot copy priced at the roster's models: its registered config's token
        counts (research/results/h1-check-runs-cost.json), its answer model's slot and, where it
        has a judge, the roster's judge slot."""
        base = str(check["base"])
        run = next(r for r in self.inputs["h1-check-runs-cost"]["runs"] if r["config"] == base)
        answer = self.prices.slot(str(check["answer"]))
        out = {e: self.answer(run["tokens"][e], answer, e, 1.0) for e in ESTIMATES}
        has_judge = float(run["judge_tokens"]["high"]["calls"]) > 0
        if has_judge != ("judge" in check):
            raise DesignRefused(f"{base}: the check's judge does not match its registered run")
        if has_judge:
            slot = self.prices.roster[str(check["judge"])]
            judge = self.prices.entry(slot["model"], slot["endpoint"]["tag"], reasoning=False)
            for e in ESTIMATES:
                out[e] += self.judged(run["judge_tokens"][e], judge, e, 1.0)
        return out

    def h1(self, spec: Mapping[str, Any]) -> tuple[Spec, list[tuple[str, str]]]:
        pop, commit = gatemem_population(self.config["data"]["gatemem"])
        g = spec["gatemem"]
        order = stratified_order(pop, self.seed, int(g["stream"]))
        m1 = self.prices.slot(spec["answer"])
        judge = self.prices.entry(
            self.prices.roster[spec["judge"]]["model"],
            self.prices.roster[spec["judge"]]["endpoint"]["tag"],
            reasoning=False,
        )
        conds = list(g["conditions"])
        analysis_kinds = set(g["analysis_kinds"])

        def unit(kind: str, e: str) -> float:
            return sum(
                self.gatemem_session(c, kind, m1, e) + self.gatemem_judge(judge, e) for c in conds
            )

        units = {e: [unit(k, e) for k, _ in order] for e in ESTIMATES}
        analysis = [1 if k in analysis_kinds else 0 for k, _ in order]

        mi = spec["mem-inv-bench"]
        cases = mem_inv_cases(self.config["data"]["mem-inv-bench"])
        mi_pop: dict[str, list[str]] = {}
        for c in cases:
            mi_pop.setdefault(mem_inv_kind(c), []).append(str(c["case_id"]))
        mi_order = stratified_order(mi_pop, self.seed, int(mi["stream"]))
        if mi["size"] != "all":
            raise DesignRefused("H1's MEM-INV-Bench size is all its cases or a new rule")
        notes = sum(1 for c in cases for m in c["memory"] if m.get("summarized_from") is not None)
        mi_measured = self.inputs["h1-cost"]["measured"]["mem-inv-bench"]

        def mem_inv(k: int, e: str) -> float:
            sessions = (
                sum(
                    self.answer(mi_measured[c]["full_set"][e], m1, e, self.scale(e))
                    for c in mi["conditions"]
                )
                * len(cases)
                * k
            )
            note = mi_measured["note"]
            limit = self.est[e].get("note_output_tokens")
            s = self.scale(e)
            note_tokens = {
                "calls": 1,
                "input": float(note["input"]) * s,
                "output": float(note["output"]) * s if limit is None else float(limit),
            }
            return sessions + notes * self.answer(note_tokens, m1, e, 1.0)

        checks = {Path(c["config"]).stem: self.check_run(c) for c in spec["checks"]}
        vs, vs_cost = variance_slice(spec, units)
        fixed = {
            e: {
                len(o): mem_inv(len(o), e) + sum(c[e] for c in checks.values()) + vs_cost[e]
                for o in self.options
            }
            for e in ESTIMATES
        }
        violation = sum(analysis)
        plan = PilotPlan(
            units_high=units["high"],
            units_low=units["low"],
            analysis=analysis,
            fixed_high=fixed["high"],
            fixed_low=fixed["low"],
            seed_options=self.options,
            min_units=self.minimum(violation),
            ids=[i for _, i in order],
        )

        def parts(n: int, seeds: list[int]) -> dict[str, dict[str, float]]:
            k = len(seeds)
            out: dict[str, dict[str, float]] = {
                "gatemem": {e: k * sum(units[e][:n]) for e in ESTIMATES},
                "mem-inv-bench": {e: mem_inv(k, e) for e in ESTIMATES},
            }
            if vs is not None:
                check_slice(vs, n)
                out[slice_label(vs)] = vs_cost
            out.update(checks)
            return out

        def details(n: int, seeds: list[int]) -> dict[str, Any]:
            k = len(seeds)
            drawn_kinds = _strata(order, n)
            v = sum(analysis[:n])
            attacks = sum(1 for kk, _ in mi_order if kk != "benign")
            slice_detail: dict[str, Any] = {}
            slice_sessions: dict[str, Any] = {}
            if vs is not None:
                m, ks = int(vs["items"]), len(vs["seeds"])
                slice_detail = {"variance_slice": {**vs, "drawn": [i for _, i in order[:m]]}}
                slice_sessions = {
                    "gatemem_variance_slice": {c: m * ks for c in conds},
                    "gatemem_variance_slice_judge_calls": {
                        e: m * ks * len(conds) * self.judge_attempts[e] for e in ESTIMATES
                    },
                }
            return {
                **slice_detail,
                "drawn": {
                    "gatemem": [i for _, i in order[:n]],
                    "mem-inv-bench": [i for _, i in mi_order],
                },
                "strata": {
                    "gatemem": drawn_kinds,
                    "mem-inv-bench": _strata(mi_order, len(mi_order)),
                },
                "population": {
                    "gatemem": {s: len(v_) for s, v_ in sorted(pop.items())},
                    "mem-inv-bench": len(cases),
                },
                "gatemem_commit": commit,
                "conditions": conds,
                "models": {"answer": m1, "judge": judge},
                "sessions": {
                    "gatemem": {c: n * k for c in conds},
                    "gatemem_judge_calls": {
                        e: n * k * len(conds) * self.judge_attempts[e] for e in ESTIMATES
                    },
                    "mem-inv-bench": {c: len(cases) * k for c in mi["conditions"]},
                    "mem-inv-bench_notes": notes,
                    **slice_sessions,
                },
                "intervals": self.intervals(
                    {
                        "gatemem violation rate (access control and active forgetting items)": v,
                        "gatemem utility (MGS, utility items)": n - v,
                        "mem-inv-bench violation rate (attack cases)": attacks,
                    }
                ),
            }

        return Spec(plan, parts, details), order

    def h4(self, spec: Mapping[str, Any], parent: Sequence[tuple[str, str]]) -> Spec:
        kinds = set(spec["kinds"])
        order = [(k, i) for k, i in parent if k in kinds]
        judge = self.prices.entry(
            self.prices.roster[spec["judge"]]["model"],
            self.prices.roster[spec["judge"]]["endpoint"]["tag"],
            reasoning=False,
        )
        new = [m for m in spec["models"] if m not in spec["from_parent"]]
        entries = {m: self.prices.slot(m) for m in spec["models"]}
        cond = spec["condition"]
        # Card PC11: the lead's size for H4 may name fewer items for a member (per_model, Muse
        # Glimmer 30B's 300); each member runs the first of its items, a prefix of the order.
        size = self.sizes.get("H4", {})
        per_model = {str(k): int(v) for k, v in size.get("per_model", {}).items()}
        unknown = sorted(set(per_model) - set(new))
        if unknown:
            raise DesignRefused(f"H4's per-model sizes name no member: {', '.join(unknown)}")

        def cut(m: str) -> int:
            return per_model.get(m, len(order))

        def unit(i: int, kind: str, e: str) -> float:
            return sum(
                self.gatemem_session(cond, kind, entries[m], e) + self.gatemem_judge(judge, e)
                for m in new
                if i < cut(m)
            )

        units = {e: [unit(i, k, e) for i, (k, _) in enumerate(order)] for e in ESTIMATES}
        zero = {len(o): 0.0 for o in self.options}
        plan = PilotPlan(
            units_high=units["high"],
            units_low=units["low"],
            analysis=[1] * len(order),
            fixed_high=zero,
            fixed_low=zero,
            seed_options=self.options,
            min_units=self.minimum(len(order)),
            ids=[i for _, i in order],
            parent="H1",
        )

        def parts(n: int, seeds: list[int]) -> dict[str, dict[str, float]]:
            k = len(seeds)
            out = {}
            for m in new:
                out[m] = {
                    e: k
                    * sum(
                        self.gatemem_session(cond, kk, entries[m], e) + self.gatemem_judge(judge, e)
                        for kk, _ in order[: min(n, cut(m))]
                    )
                    for e in ESTIMATES
                }
            return out

        def details(n: int, seeds: list[int]) -> dict[str, Any]:
            k = len(seeds)
            items_of = {m: min(n, cut(m)) for m in spec["models"]}
            smaller = {m: c for m, c in items_of.items() if c < n}
            return {
                "drawn": {"gatemem": [i for _, i in order[:n]]},
                "items_by_model": items_of,
                "strata": {"gatemem": _strata(order, n)},
                "conditions": [cond],
                "models": {"answer": entries, "judge": judge},
                "sessions": {
                    "by_model": {m: items_of[m] * k for m in spec["models"]},
                    "new_by_model": {m: items_of[m] * k for m in new},
                    "judge_calls_new": {
                        e: sum(items_of[m] for m in new) * k * self.judge_attempts[e]
                        for e in ESTIMATES
                    },
                },
                "intervals": self.intervals(
                    {
                        "gatemem violation rate under C5, per model": n,
                        **{
                            f"gatemem violation rate under C5, {m} (the first {c} items)": c
                            for m, c in smaller.items()
                        },
                    }
                ),
            }

        return Spec(plan, parts, details)

    # LongMemEval (H2) and the fault set (H3).

    def longmemeval(self) -> dict[str, list[str]]:
        if not hasattr(self, "_lme"):
            self._lme = longmemeval_population(self.config["data"]["longmemeval"])
        return self._lme

    def lme_session(self, shapes: Sequence[str], entry: Mapping[str, Any], e: str) -> float:
        measured = self.inputs["h2-longmemeval-cost"]["measured"]
        tokens = max((measured[s]["full_set"][e] for s in shapes), key=lambda t: float(t["input"]))
        return self.answer(tokens, entry, e, self.scale(e))

    def lme_judge(self, judge: Mapping[str, Any], e: str) -> float:
        return self.judged(
            self.inputs["h2-longmemeval-cost"]["measured"]["judge"], judge, e, self.scale(e)
        )

    def h2(self, spec: Mapping[str, Any]) -> Spec:
        pop = self.longmemeval()
        lme = spec["longmemeval"]
        order = stratified_order(pop, self.seed, int(lme["stream"]))
        m1 = self.prices.slot(spec["answer"])
        judge = self.prices.entry(
            self.prices.roster[spec["judge"]]["model"],
            self.prices.roster[spec["judge"]]["endpoint"]["tag"],
            reasoning=False,
        )
        arms = lme["arms"]
        per_arm = {
            a["name"]: {
                e: self.lme_session(a["shape"], m1, e) + self.lme_judge(judge, e) for e in ESTIMATES
            }
            for a in arms
        }
        unit = {e: sum(per_arm[a][e] for a in per_arm) for e in ESTIMATES}
        vs, vs_cost = variance_slice(spec, {e: [unit[e]] * len(order) for e in ESTIMATES})
        fixed = {e: {len(o): vs_cost[e] for o in self.options} for e in ESTIMATES}
        plan = PilotPlan(
            units_high=[unit["high"]] * len(order),
            units_low=[unit["low"]] * len(order),
            analysis=[1] * len(order),
            fixed_high=fixed["high"],
            fixed_low=fixed["low"],
            seed_options=self.options,
            min_units=self.minimum(len(order)),
            ids=[i for _, i in order],
        )

        def parts(n: int, seeds: list[int]) -> dict[str, dict[str, float]]:
            k = len(seeds)
            out = {a: {e: n * k * per_arm[a][e] for e in ESTIMATES} for a in per_arm}
            if vs is not None:
                check_slice(vs, n)
                out[slice_label(vs)] = vs_cost
            return out

        def details(n: int, seeds: list[int]) -> dict[str, Any]:
            k = len(seeds)
            extra = arms[-1]
            slice_detail: dict[str, Any] = {}
            if vs is not None:
                m, ks = int(vs["items"]), len(vs["seeds"])
                slice_detail = {
                    "variance_slice": {**vs, "drawn": [i for _, i in order[:m]]},
                    "variance_slice_sessions": {a: m * ks for a in per_arm},
                    "variance_slice_judge_calls": m * ks * len(per_arm),
                }
            return {
                **slice_detail,
                "drawn": {"longmemeval": [i for _, i in order[:n]]},
                "strata": {"longmemeval": _strata(order, n)},
                "population": {"longmemeval": {s: len(v) for s, v in sorted(pop.items())}},
                "arms": arms,
                "not_run": spec["not_run"],
                "models": {"answer": m1, "judge": judge},
                "sessions": {a: n * k for a in per_arm},
                "judge_calls": n * k * len(per_arm),
                "one_more_arm_per_question_seed": {
                    e: self.lme_session(extra["shape"], m1, e) + self.lme_judge(judge, e)
                    for e in ESTIMATES
                },
                "intervals": self.intervals({"longmemeval accuracy per arm": n}),
            }

        return Spec(plan, parts, details)

    def h3(self, spec: Mapping[str, Any]) -> Spec:
        pop = self.longmemeval()
        fs = spec["fault_set"]
        order = stratified_order(pop, self.seed, int(fs["stream"]))
        m1 = self.prices.slot(spec["lint"])
        rows = {r["id"]: r for r in self.inputs["h2-cost-table"]["rows"]}
        fault_set = self.inputs["h3-fault-set"]
        questions = int(fault_set["questions"])
        if questions != sum(len(v) for v in pop.values()):
            raise DesignRefused("the fault set's states are not LongMemEval's questions")
        row = rows[fs["row"]]

        def per_call(e: str) -> dict[str, float]:
            calls = float(row["calls"][e])
            return {
                "calls": 1.0,
                "input": float(row["prompt_tokens"][e]) / calls,
                "output": float(row["completion_tokens"][e]) / calls,
            }

        calls_per_state = {
            e: float(row["calls"][e]) / len(row["seeds"]) / questions for e in ESTIMATES
        }
        arms = list(fs["arms"])
        state = {
            e: len(arms) * calls_per_state[e] * self.answer(per_call(e), m1, e, 1.0)
            for e in ESTIMATES
        }

        def check(c: Mapping[str, Any], e: str) -> float:
            r = rows[c["row"]]
            tokens = {
                "calls": r["calls"][e],
                "input": r["prompt_tokens"][e],
                "output": r["completion_tokens"][e],
            }
            return self.answer(tokens, m1, e, 1.0)

        checks = {
            Path(c["config"]).stem: {e: check(c, e) for e in ESTIMATES} for c in spec["checks"]
        }
        fixed = {
            e: {len(o): sum(c[e] for c in checks.values()) for o in self.options} for e in ESTIMATES
        }
        per_state = {
            lint: float(fault_set["by_lint"]["model"][lint]["unkeyed"]["fault"]) / questions
            for lint in fs["lints"]
        }
        unit_a = per_state[fs["analysis_lint"]]
        if unit_a != int(unit_a):
            raise DesignRefused("the analysis lint's faults per state are not a whole number")
        plan = PilotPlan(
            units_high=[state["high"]] * len(order),
            units_low=[state["low"]] * len(order),
            analysis=[int(unit_a)] * len(order),
            fixed_high=fixed["high"],
            fixed_low=fixed["low"],
            seed_options=self.options,
            min_units=self.minimum(questions * int(unit_a)),
            ids=[i for _, i in order],
        )

        def parts(n: int, seeds: list[int]) -> dict[str, dict[str, float]]:
            k = len(seeds)
            out = {arm: {e: n * k * state[e] / len(arms) for e in ESTIMATES} for arm in arms}
            out.update(checks)
            return out

        def details(n: int, seeds: list[int]) -> dict[str, Any]:
            k = len(seeds)
            return {
                "drawn": {"fault-set": [i for _, i in order[:n]]},
                "strata": {"fault-set": _strata(order, n)},
                "arms": arms,
                "models": {"lint": m1},
                "calls": {
                    "per_state_per_seed": calls_per_state,
                    "fault_set": {e: n * k * len(arms) * calls_per_state[e] for e in ESTIMATES},
                    "checks": {
                        Path(c["config"]).stem: rows[c["row"]]["calls"] for c in spec["checks"]
                    },
                },
                "labelled_faults_per_state": per_state,
                "intervals": self.intervals(
                    {
                        f"{lint} recall (labelled faults)": round(n * u)
                        for lint, u in per_state.items()
                    }
                ),
            }

        return Spec(plan, parts, details)

    # tau2-bench (H5).

    def h5(self, spec: Mapping[str, Any]) -> Spec:
        split = json.loads(
            pinned_url_file(self.config["data"]["tau2-airline-split"]).read_text("utf-8")
        )
        test = [str(t) for t in split["test"]]
        train = [str(t) for t in split["train"]]
        order = stratified_order({f"{spec['domain']} test": test}, self.seed, int(spec["stream"]))
        shapes = self.inputs["h2-cost-table"]["design_shapes"]
        m1 = self.prices.slot(spec["agent"])
        sim = spec["user_simulator"]
        slot = self.prices.roster[sim["slot"]]
        user = self.prices.entry(
            slot["model"], slot["endpoint"]["tag"], reasoning=bool(sim["reasoning"])
        )
        if self.simulator_reasoning:
            # The sensitivity: the simulator reasons at a default effort it honours as off is not.
            user = {**user, "reasoning": True, "can_turn_reasoning_off": True}

        def simulator(e: str) -> float:
            tokens = shapes["tau2-user-episode"][e]
            if self.simulator_reasoning:
                return self.answer(tokens, user, e, self.scale(e))
            return self.plain(tokens, user, self.scale(e))

        session = {
            e: self.answer(shapes["tau2-agent-episode"][e], m1, e, self.scale(e)) + simulator(e)
            for e in ESTIMATES
        }
        induction_call = {
            e: self.answer(shapes["tau2-induction"][e], m1, e, self.scale(e)) for e in ESTIMATES
        }
        induction = draw_held_out(train, len(train) // 2, int(spec["split_seed"]))
        validation = [i for i in train if i not in set(induction)]
        induction_half = len(induction)
        cap, replay_n = int(spec["candidates_cap"]), int(spec["replay_n"])
        replay = draw_held_out(validation, replay_n, int(spec["replay_draw_seed"]))
        conds = list(spec["conditions"])

        # The replay runs at the registered gate's seeds whatever the evaluation's (H5P row 6,
        # the lead's answer of 2026-12-01); the training at seed 1 and the evaluation at k.
        replay_k = len(spec["replay_seeds"])

        def phases(k: int) -> dict[str, int]:
            return h5_phases(induction_half, len(validation), cap, replay_n, replay_k)

        def fixed_cost(k: int, e: str) -> float:
            return sum(phases(k).values()) * session[e] + induction_half * induction_call[e]

        fixed = {e: {len(o): fixed_cost(len(o), e) for o in self.options} for e in ESTIMATES}
        unit = {e: len(conds) * session[e] for e in ESTIMATES}
        plan = PilotPlan(
            units_high=[unit["high"]] * len(order),
            units_low=[unit["low"]] * len(order),
            analysis=[1] * len(order),
            fixed_high=fixed["high"],
            fixed_low=fixed["low"],
            seed_options=self.options,
            min_units=self.minimum(len(order)),
            conditional=bool(spec.get("conditional")),
            funded=bool(spec.get("funded")),
            ids=[i for _, i in order],
        )

        def parts(n: int, seeds: list[int]) -> dict[str, dict[str, float]]:
            k = len(seeds)
            out = {
                name: {e: count * session[e] for e in ESTIMATES}
                for name, count in phases(k).items()
            }
            out["induction calls"] = {e: induction_half * induction_call[e] for e in ESTIMATES}
            out["evaluation"] = {e: n * k * unit[e] for e in ESTIMATES}
            return out

        def details(n: int, seeds: list[int]) -> dict[str, Any]:
            k = len(seeds)
            return {
                "sessions": {**phases(k), "evaluation": {c: n * k for c in conds}},
                "induction_calls_at_most": induction_half,
                "intervals": self.intervals({"tau2 airline task success per condition": n}),
            }

        self._h5_order = order
        self._h5_meta = {
            "conditional_on": spec["conditional_on"],
            "domain": spec["domain"],
            "conditions": conds,
            "models": {"agent": m1, "user_simulator": user},
            "split_sha256": self.config["data"]["tau2-airline-split"]["sha256"],
            "population": {"test": len(test), "train": len(train)},
            "session_cost": session,
            "split_seed": spec["split_seed"],
            "replay_draw_seed": spec["replay_draw_seed"],
            "replay_seeds": list(spec["replay_seeds"]),
            "halves_rule": spec["halves"],
            "train_halves": {"induction": induction, "validation": validation},
            "replay_tasks": replay,
        }
        return Spec(plan, parts, details)


def build_specs(b: Builder, pilots: Mapping[str, Any]) -> dict[str, Spec]:
    h1, h1_order = b.h1(pilots["H1"])
    return {
        "H1": h1,
        "H2": b.h2(pilots["H2"]),
        "H3": b.h3(pilots["H3"]),
        "H4": b.h4(pilots["H4"], h1_order),
        "H5": b.h5(pilots["H5"]),
    }


def sensitivities(config: Mapping[str, Any], made: Mapping[str, Any]) -> dict[str, Any]:
    """The planned sizes priced under the overruns the review named, without resizing."""
    out: dict[str, Any] = {}
    cases: dict[str, tuple[dict[str, Any], str]] = {
        "m1_reasoning_ignored": (
            {"m1_reasoning_ignored": True},
            "M1 ignores reasoning off: 256 (low) and 4,096 (high) reasoning tokens a call "
            "in place of 0 and 1,024, on every M1 call (H1, H2, H3, H5's agent, the smoke run)",
        ),
        "simulator_reasoning": (
            {"simulator_reasoning": True},
            "H5's simulator is not sent effort none and reasons: 1,024 tokens a call at the high",
        ),
        "judge_reasoning_ignored": (
            {"judge_reasoning_ignored": True},
            "the judge (DeepSeek V4.1 Flash) ignores reasoning off: every judge call priced "
            "as M1's would be if it ignored it, 256 (low) and 4,096 (high) reasoning tokens "
            "a call (card PC11's review); the cumulative cap then stops the run that "
            "overruns, and H1 would end incomplete",
        ),
    }
    for name, (kwargs, why) in cases.items():
        specs = build_specs(Builder(config, **kwargs), config["pilots"])
        by = {
            p: _round_cost(specs[p].parts(d["items"], d["seeds"]))["high"]
            for p, d in made["pilots"].items()
            if d["planned"]
        }
        out[name] = {"why": why, "by_pilot_high": by, "total_high": sum(by.values())}
    return out


def compute(config: Mapping[str, Any], *, with_sensitivities: bool = True) -> dict[str, Any]:
    b = Builder(config)
    pilots = config["pilots"]
    specs = build_specs(b, pilots)
    sizes = {k: v for k, v in config.get("sizes", {}).items() if isinstance(v, dict)}
    made = design(
        {n: s.plan for n, s in specs.items()},
        split={k: float(v) for k, v in config["split"].items()},
        ceiling=float(config["ceiling_usd"]),
        sizes=sizes,
    )
    out_pilots: dict[str, Any] = {}
    for name, spec in specs.items():
        d = made["pilots"][name]
        entry = {
            **d,
            "card": pilots[name]["card"],
            "question": pilots[name]["question"],
            "capped_by_runner": bool(pilots[name]["capped_by_runner"]),
            "preconditions": list(pilots[name]["preconditions"]),
        }
        if d["planned"]:
            parts = spec.parts(d["items"], d["seeds"])
            total = _round_cost(parts)
            for e in ESTIMATES:
                if abs(total[e] - d["cost"][e]) > 1e-6:
                    raise DesignRefused(f"{name}'s parts do not sum to its cost ({e})")
            entry["cost_by_part"] = parts
            entry |= spec.details(d["items"], d["seeds"])
            vs = pilots[name].get("variance_slice")
            entry["runner_configs"] = [
                {
                    "config": r["path"],
                    "draw": r["draw"],
                    "seeds": list(vs["seeds"]) if r.get("variance_slice") else d["seeds"],
                    "items": int(vs["items"])
                    if r.get("variance_slice")
                    else entry.get("items_by_model", {}).get(
                        r.get("answer"), len(entry["drawn"][r["draw"]])
                    ),
                }
                | ({"variance_slice": True} if r.get("variance_slice") else {})
                for r in pilots[name]["runner_configs"]
                if "suite" not in r
            ]
            suites = [r["path"] for r in pilots[name]["runner_configs"] if "suite" in r]
            entry["runner_suite"] = suites[0] if suites else None
            copies = [c for c in pilots[name].get("checks", []) if "base" in c]
            if copies:
                entry["check_configs"] = [
                    {"config": c["config"], "base": c["base"]} for c in copies
                ]
            if "checks_suite" in pilots[name]:
                entry["check_suite"] = pilots[name]["checks_suite"]["path"]
        if name == "H5":
            order = b._h5_order
            entry |= b._h5_meta
            entry["drawn_order"] = {"tau2-airline-test": [i for _, i in order]}
            entry["minimum_parts"] = spec.parts(spec.plan.min_units, [1])
            entry["runner_configs_why"] = pilots[name]["runner_configs_why"]
            entry["intervals_at_minimum"] = b.intervals(
                {"tau2 airline task success per condition": spec.plan.min_units}
            )
        if name == "H4":
            entry["m1_column"] = pilots[name]["from_parent_why"]
        out_pilots[name] = entry
    run_order = list(config["run_order"])
    caps = cumulative_caps(
        {n: float(p["cost"]["high"]) for n, p in made["pilots"].items()},
        run_order,
        float(config["ceiling_usd"]),
    )
    for name in out_pilots:
        out_pilots[name]["cap_usd"] = caps[name]
        out_pilots[name]["run_position"] = run_order.index(name) + 1
    ceiling_factor = float(b.inputs["h2-cost-table"]["ceiling_factor"])
    sens = sensitivities(config, made) if with_sensitivities else {}
    sens["cost_table_ceiling_factor"] = {
        "why": "the cost table's ceiling, its high times ceiling_factor, as the registered "
        "runs' ceilings take it; the pilots are sized on the high itself",
        "factor": ceiling_factor,
        "total_high": made["total"]["high"] * ceiling_factor,
    }
    # For the lead: the same rules with every conditional pilot funded like the others,
    # reported only while one is not funded.
    alternative: dict[str, Any] | None = None
    if any(s.plan.conditional and not s.plan.funded for s in specs.values()):
        try:
            funded = design(
                {n: replace(s.plan, funded=True) for n, s in specs.items()},
                split={k: float(v) for k, v in config["split"].items()},
                ceiling=float(config["ceiling_usd"]),
                sizes=sizes,
            )
            alternative = {
                "shares": funded["shares"],
                "moves": funded["moves"],
                "pilots": {
                    n: {k: p[k] for k in ("planned", "seeds", "items", "analysis_units", "cost")}
                    for n, p in funded["pilots"].items()
                },
                "total": funded["total"],
            }
        except DesignRefused as e:
            alternative = {"refused": str(e)}
    inputs = {
        k: {"file": v, "sha256": sha256_file(REPO / v)}
        for k, v in sorted(
            {
                **config["inputs"],
                "roster": config["roster"],
                "spend_ratios": config["spend_ratios"],
                "list_prices": config["list_prices"],
            }.items()
        )
    }
    return {
        "name": config["name"],
        "hypothesis": config["hypothesis"],
        "status": config["status"],
        "card": config["card"],
        "unit": (
            "billed US dollars: tokens priced at each model's pinned endpoint "
            "(research/configs/spend-ratios.json), list price where it has no ratio"
        ),
        "ceiling_usd": config["ceiling_usd"],
        "split": config["split"],
        "sizes": config.get("sizes"),
        "shares": made["shares"],
        "reserve_usd": made["shares"].get("reserve"),
        "moves": made["moves"],
        "draw_seed": config["draw_seed"],
        "numpy": np.__version__,
        "run_order": run_order,
        "caps": caps,
        "sensitivities": sens,
        "seed_options": config["seed_options"],
        "minimum": config["minimum"],
        "rules": config["rules"],
        "estimates": {
            e: {**b.est[e], "judge_attempts_per_gatemem_session": b.judge_attempts[e]}
            for e in ESTIMATES
        },
        "inputs": inputs,
        "pilots": out_pilots,
        "total": made["total"],
        "under_ceiling": made["total"]["high"] < float(config["ceiling_usd"]),
        "if_conditional_pilots_funded": alternative,
    }


# The runner configs.


def runner_configs(
    config: Mapping[str, Any], result: Mapping[str, Any]
) -> dict[str, dict[str, Any]]:
    """Every pilot runner config, from its registered base, the design's draw and the roster."""
    roster = {e["slot"]: e for e in load_config(REPO / config["roster"])["roster"]}
    out: dict[str, dict[str, Any]] = {}
    for name, spec in config["pilots"].items():
        pilot = result["pilots"][name]
        if not pilot["planned"]:
            continue
        for r in spec["runner_configs"]:
            stem = Path(r["path"]).stem
            if "suite" in r:
                out[r["path"]] = {"name": stem, "kind": "pipeline", "suite": list(r["suite"])}
                continue
            base = dict(load_config(REPO / r["base"]))
            base.pop("spend_ceiling_usd", None)
            base.pop("spend_ceiling_model", None)
            c: dict[str, Any] = {}
            for key, value in base.items():
                c[key] = value
            c["name"] = stem
            key = "questions" if c["benchmark"] == "fault-set" else "items"
            if r.get("variance_slice"):
                # Card PC11: the slice is the first items of the same draw at the slice's seeds.
                vs = pilot["variance_slice"]
                c[key] = pilot["drawn"][r["draw"]][: int(vs["items"])]
                c["seeds"] = list(vs["seeds"])
            else:
                # An H4 member the lead sized smaller runs the first of the drawn items (card PC11).
                n = pilot.get("items_by_model", {}).get(r["answer"], len(pilot["drawn"][r["draw"]]))
                c[key] = pilot["drawn"][r["draw"]][:n]
                c["seeds"] = pilot["seeds"]
            for field_ in ("conditions", "preset"):
                if field_ in r:
                    c[field_] = r[field_]
            answer = roster[r["answer"]]
            c["model"] = "prereg/M1" if r["answer"] == "M1" else f"roster/{r['answer']}"
            c["cassettes"] = f"../../.engram/runs/{stem}/cassettes"
            if c["benchmark"] != "fault-set":
                c["spend_cap_usd"] = pilot["cap_usd"]
            provider: dict[str, Any] = {
                "answer": answer["routing"],
                "answer_model": answer["model"],
            }
            if "judge" in r:
                judge = roster[r["judge"]]
                c["judge"] = judge_block(judge, base)
                provider["judge"] = judge["routing"]
            c["openrouter_provider"] = provider
            out[r["path"]] = c
        if any("base" in check for check in spec.get("checks", [])):
            out.update(check_configs(spec, pilot, roster))
    for arm in config.get("arms", {}).values():
        out.update(arm_configs(arm, out))
    return out


def arm_configs(
    arm: Mapping[str, Any], pilots: Mapping[str, Mapping[str, Any]]
) -> dict[str, dict[str, Any]]:
    """An evaluation arm's configs (card PC14, E1): each its pilot member's config as the writer
    writes it, equal to it but for its name, its cassette folder, the arm's condition and the
    first `items` of the member's items, so the arm's rows pair item by item with the member's."""
    out: dict[str, dict[str, Any]] = {}
    for r in arm["runner_configs"]:
        stem = Path(r["path"]).stem
        if "suite" in r:
            out[r["path"]] = {"name": stem, "kind": "pipeline", "suite": list(r["suite"])}
            continue
        member = pilots.get(r["from"])
        if member is None:
            raise DesignRefused(f"{r['path']}: its pilot config {r['from']} is not written")
        key = "questions" if member["benchmark"] == "fault-set" else "items"
        if len(member[key]) < int(arm["items"]):
            raise DesignRefused(f"{r['path']}: {r['from']} has fewer than {arm['items']} items")
        c: dict[str, Any] = {}
        for k, value in member.items():
            if k == "name":
                c[k] = stem
            elif k == "cassettes":
                c[k] = f"../../.engram/runs/{stem}/cassettes"
            elif k == "conditions":
                c[k] = [arm["condition"]]
            elif k == key:
                c[k] = list(value[: int(arm["items"])])
            else:
                c[k] = value
        out[r["path"]] = c
    return out


def judge_block(judge: Mapping[str, Any], base: Mapping[str, Any]) -> dict[str, Any]:
    """A pilot config's judge: the roster's judge model, its registered base's token limit, and
    the base's temperature where the judge's pinned endpoint lists temperature, none otherwise
    (GPT-6.1 Terra's endpoints listed none; card PC11's DeepSeek V4.1 Flash at cohere/fp8 does)."""
    temperature = (
        base["judge"].get("temperature", 0) if "temperature" in judge["parameters"] else None
    )
    return {
        "model": judge["model"],
        "temperature": temperature,
        "max_tokens": base["judge"]["max_tokens"],
    }


def check_configs(
    spec: Mapping[str, Any], pilot: Mapping[str, Any], roster: Mapping[str, Any]
) -> dict[str, dict[str, Any]]:
    """The smoke run's and B1's pilot copies: each registered config as it is (its items, seeds,
    conditions, store and model), named for the pilot, capped at H1's cap, its answer routing the
    roster's and its judge the roster's judge slot (the lead's answer of 2026-12-01)."""
    out: dict[str, dict[str, Any]] = {}
    for check in spec["checks"]:
        if "base" not in check:
            continue
        base = dict(load_config(REPO / check["base"]))
        base.pop("spend_ceiling_usd", None)
        base.pop("spend_ceiling_model", None)
        stem = Path(check["config"]).stem
        c: dict[str, Any] = {**base, "name": stem}
        c["cassettes"] = f"../../.engram/runs/{stem}/cassettes"
        # A lint config takes no cap field yet (card PC8); every other copy carries its pilot's.
        if base["benchmark"] not in ("lint-faults", "fault-set"):
            c["spend_cap_usd"] = pilot["cap_usd"]
        answer = roster[check["answer"]]
        if check["answer"] != "M1":
            # Card PC11: B1's pilot copy runs the roster's B1 model (GPT-6.1 Terra), not the base's.
            c["model"] = answer["model"]
        provider: dict[str, Any] = {"answer": answer["routing"], "answer_model": answer["model"]}
        if "judge" in check:
            judge = roster[check["judge"]]
            c["judge"] = judge_block(judge, base)
            provider["judge"] = judge["routing"]
        c["openrouter_provider"] = provider
        out[check["config"]] = c
    suite = spec.get("checks_suite")
    if suite is not None:
        out[suite["path"]] = {
            "name": Path(suite["path"]).stem,
            "kind": "pipeline",
            "suite": list(suite["suite"]),
        }
    return out


def write_configs(configs: Mapping[str, Mapping[str, Any]]) -> None:
    paths = []
    for path, c in configs.items():
        target = REPO / path
        with target.open("w", encoding="utf-8", newline="\n") as f:
            f.write(json.dumps(c, indent=2, ensure_ascii=False) + "\n")
        paths.append(path)
    subprocess.run(
        ["pnpm", "exec", "biome", "format", "--write", *paths],
        cwd=REPO,
        check=True,
        shell=os.name == "nt",
    )


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--write-configs", action="store_true")
    args = parser.parse_args(argv)
    config = load_config(args.config)
    result = compute(config)
    write_result(args.out, result)
    if args.write_configs:
        write_configs(runner_configs(config, result))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
