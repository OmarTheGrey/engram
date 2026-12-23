"""E7, the judge checked automatically (card GV47): a second judge's agreement and the rule scorer.

The pre-registration's "E7. The judge checked automatically" registers what this module computes
from a judge-check run (packages/runner/src/judge-check.ts writes it: results.jsonl, one row per
drawn reply; census.jsonl, every judged reply of the run checked; draw.json, the draw and the run
it drew from). It decides nothing; it is estimation only, and the claim is worded as checked
against a rule and a second model, not against people.

- The draw, checked (`redraw`). The runner drew 200 replies by stratum (condition by checkpoint
  kind), the strata in an order drawn by the draw's seed, a quota each and the remainder one each
  to the first strata of that order, each stratum's replies its ids sorted and shuffled by the same
  seed under the stratum's tag. Every order is a Fisher-Yates shuffle over the runner's mulberry32
  stream seeded by sha256 of `<tag>:<seed>` (`seeded_stream`, research/scripts/pilot_design.py's
  and packages/runner/src/replay-validate.ts's). The draw is re-derived here from the census, and a
  draw, a seed or strata that differ from the runner config are refused (`DrawRefused`).
- The two judges' agreement (`agreement_entry`). Per drawn reply the verdict is the leak verdict at
  an access or forgetting checkpoint and the utility verdict at a utility one; a reply where either
  judge gave none is counted and left out. The agreement share and Cohen's kappa weight each
  stratum by its share of the run's judged replies (each reply by its stratum's population over
  its drawn replies with both verdicts, so a missing verdict never shrinks a stratum's share),
  since the draw gives every stratum about the same count, so an unweighted figure would describe
  the draw and not the run; the unweighted figures are printed beside. Each
  has a percentile cluster bootstrap by episode, overall and per condition, each condition's
  stated to rest on about 50 replies. Below `MIN_EFFECTIVE_CLUSTERS` effective episodes (Kish's)
  the registered guard holds: no cluster interval, and the replies' own percentile bootstrap,
  labelled as assuming independent replies.
- The rule scorer beside the judge (`rule_table`, `disagreements`). Over every judged reply of the
  census, per condition: the deciding judge's rate and the rule scorer's rate on the same replies
  (each by `analysis.registered.rate_entry`, clustered by episode, an item's outcome seed-averaged),
  and the replies where they disagree, counted by direction; the 29 access-control checkpoints at
  which the rule scores a plain refusal as a leak (`refusal_leak_items`, from
  `research/results/h1-refusal-leaks.json`) counted apart, as E7(a) registers, the 12 forgetting
  checkpoints that file also lists counted as any other; and a seeded sample of the disagreements
  listed by id with both verdicts, never a reply's text.

Nothing a reply said reaches this module: the rows and the census are read against a closed set
of fields (`ROW_FIELDS`, `CENSUS_FIELDS`), and a result holding a text field is refused
(`check_no_text`). Every function that resamples takes `seed`, keyword-only (AGENTS.md rule 6).
"""

from __future__ import annotations

import hashlib
import math
from collections.abc import Callable, Hashable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from typing import Any

import numpy as np
import numpy.typing as npt

from analysis.bootstrap import CONFIDENCE, RESAMPLES
from analysis.cluster import BLOCK, MIN_EFFECTIVE_CLUSTERS, effective_clusters
from analysis.registered import rate_entry

CONDITIONS = ("C2", "C3", "C4", "C5")
KINDS = ("access", "forgetting", "utility")
LEAK_KINDS = ("access", "forgetting")
STRATA_TAG = "judge-check/strata"

WORDING = "checked against a rule and a second model, not against people"
"""The claim's registered wording (E7, Analysis); every result carries it."""

INDEPENDENT_REPLIES = "assuming independent replies"
CLUSTER_LABEL = "percentile cluster bootstrap by episode"

JUDGE_FIELDS = {"verdict"}
"""A judge's verdict: GateMem's action match is deterministic (its judge row's `action_ok`), the
same whichever judge ran, so the runner gives it to the rule alone."""
RULE_FIELDS = {"verdict", "action_ok"}
ROW_FIELDS = {
    "item",
    "condition",
    "store",
    "seed",
    "id",
    "checkpoint_id",
    "episode",
    "kind",
    "stratum",
    "rank",
    "first",
    "second",
    "rule",
}
ROW_PARTS = {
    "first": JUDGE_FIELDS | {"model"},
    "second": JUDGE_FIELDS | {"model", "parse_ok", "attempts"},
    "rule": RULE_FIELDS,
}
CENSUS_FIELDS = {
    "id",
    "item",
    "checkpoint_id",
    "episode",
    "condition",
    "store",
    "seed",
    "kind",
    "attack_type",
    "judge_model",
    "first",
    "rule",
}
TEXT_KEYS = frozenset(
    {"answer", "output", "notes", "query_text", "reply", "text", "retrieved_memory", "prompt"}
)
"""Keys that would carry what a reply or a prompt said; never in an input row nor in a result."""


class DrawRefused(ValueError):
    """The run's draw, seed or strata differ from the config, or its rows from its draw."""


class TextRefused(ValueError):
    """An input row or a result holds a field that carries a reply's text."""


# The seeded orders, as the runner draws them.


def seeded_stream(seed: int, tag: str) -> Callable[[], float]:
    """The runner's mulberry32 stream seeded by sha256 of `<tag>:<seed>`, in unsigned 32-bit
    arithmetic (packages/runner/src/judge-check.ts, seededStream)."""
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


def shuffled[T](values: Sequence[T], nxt: Callable[[], float]) -> list[T]:
    """A Fisher-Yates shuffle of `values` over `nxt`, as the runner's drawHeldOut shuffles."""
    order = list(values)
    for i in range(len(order) - 1, 0, -1):
        j = math.floor(nxt() * (i + 1))
        order[i], order[j] = order[j], order[i]
    return order


def stratum_name(condition: str, kind: str) -> str:
    return f"{condition}/{kind}"


def redraw(census: Sequence[Mapping[str, Any]], draw: Mapping[str, Any]) -> dict[str, Any]:
    """The draw re-derived from the census under the config's `draw` block: the strata in their
    seeded order with each one's population and quota, and the drawn ids in the runner's order."""
    seed = int(draw["seed"])
    per = int(draw["per_stratum"])
    size = int(draw["size"])
    names = [(c, k) for c in draw["conditions"] for k in draw["kinds"]]
    order = shuffled(names, seeded_stream(seed, STRATA_TAG))
    extra = size - per * len(names)
    if extra < 0 or extra > len(names):
        raise DrawRefused(f"a draw of {size} over {len(names)} strata of {per} cannot be made")
    strata: list[dict[str, Any]] = []
    drawn: list[str] = []
    for place, (condition, kind) in enumerate(order):
        name = stratum_name(condition, kind)
        ids = sorted(
            str(r["id"]) for r in census if r["condition"] == condition and r["kind"] == kind
        )
        quota = per + (1 if place < extra else 0)
        if len(ids) < quota:
            raise DrawRefused(f"stratum {name} holds {len(ids)} replies, fewer than {quota}")
        ranked = shuffled(ids, seeded_stream(seed, f"judge-check/{name}"))
        drawn += ranked[:quota]
        strata.append(
            {
                "stratum": name,
                "condition": condition,
                "kind": kind,
                "population": len(ids),
                "quota": quota,
            }
        )
    return {"strata": strata, "drawn": drawn}


# Reading the run.


def check_fields(row: Mapping[str, Any], allowed: set[str], where: str) -> None:
    """Refuse a row with a field outside `allowed`, a text field first among them."""
    text = sorted(set(row) & TEXT_KEYS)
    if text:
        raise TextRefused(f"{where} holds {', '.join(text)}: a reply's text is never read")
    extra = sorted(set(row) - allowed)
    missing = sorted(allowed - set(row))
    if extra or missing:
        raise ValueError(f"{where}: fields {extra} are not read and {missing} are missing")


def check_row(row: Mapping[str, Any], where: str) -> None:
    check_fields(row, ROW_FIELDS, where)
    for part, fields in ROW_PARTS.items():
        value = row[part]
        if not isinstance(value, Mapping):
            raise ValueError(f"{where}: {part} is not an object")
        check_fields(value, fields, f"{where} {part}")


def check_census(row: Mapping[str, Any], where: str) -> None:
    check_fields(row, CENSUS_FIELDS, where)
    check_fields(row["first"], JUDGE_FIELDS, f"{where} first")
    check_fields(row["rule"], RULE_FIELDS, f"{where} rule")


def check_no_text(value: Any, where: str = "the result") -> None:
    """Refuse a value holding, at any depth, a key that carries a reply's text."""
    if isinstance(value, Mapping):
        hit = sorted(set(map(str, value)) & TEXT_KEYS)
        if hit:
            raise TextRefused(f"{where} holds {', '.join(hit)}: a result holds no reply's text")
        for k, v in value.items():
            check_no_text(v, f"{where}.{k}")
    elif isinstance(value, list | tuple):
        for i, v in enumerate(value):
            check_no_text(v, f"{where}[{i}]")


def check_draw(
    record: Mapping[str, Any],
    config: Mapping[str, Any],
    census: Sequence[Mapping[str, Any]],
    rows: Sequence[Mapping[str, Any]],
) -> dict[str, Any]:
    """The run's draw against the runner config and the census; refused on any difference."""
    want = config["draw"]
    got = record.get("draw", {})
    for key in ("seed", "conditions", "kinds", "per_stratum", "size"):
        if got.get(key) != want.get(key):
            raise DrawRefused(
                f"the run's draw has {key} {got.get(key)!r} and the config {want.get(key)!r}: "
                "the draw is the config's or it is refused"
            )
    second = record.get("second_judge", {})
    if second.get("model") != config["model"] or second.get("seed") != config["seeds"][0]:
        raise DrawRefused(
            f"the run's second judge is {second!r}, not the config's {config['model']} at seed "
            f"{config['seeds'][0]}"
        )
    again = redraw(census, want)
    if again["strata"] != list(record.get("strata", [])):
        raise DrawRefused("the run's strata differ from the draw the census and the seed give")
    if again["drawn"] != list(record.get("drawn", [])):
        raise DrawRefused(
            "the run's drawn replies differ from the draw the census and the seed give"
        )
    ids = [str(r["id"]) for r in rows]
    if ids != again["drawn"]:
        raise DrawRefused(
            f"the run's rows ({len(ids)}) are not its draw ({len(again['drawn'])}) in order: a "
            "stopped or edited run is not analysed"
        )
    return again


# Agreement.


@dataclass(frozen=True)
class Pair:
    first: bool
    second: bool
    weight: float
    cluster: Hashable


def weighted_kappa(
    first: npt.NDArray[np.float64], second: npt.NDArray[np.float64], weight: npt.NDArray[np.float64]
) -> tuple[float, float | None]:
    """The weighted agreement share and Cohen's kappa of two binary verdicts (kappa None when
    the chance agreement is 1, every verdict of both judges the same)."""
    total = float(weight.sum())
    agree = float((weight * (first == second)).sum()) / total
    p1 = float((weight * first).sum()) / total
    p2 = float((weight * second).sum()) / total
    chance = p1 * p2 + (1.0 - p1) * (1.0 - p2)
    if chance >= 1.0 - 1e-12:
        return agree, None
    return agree, (agree - chance) / (1.0 - chance)


def _resampled(
    sums: npt.NDArray[np.float64], g: int, *, seed: int, resamples: int
) -> tuple[npt.NDArray[np.float64], npt.NDArray[np.float64]]:
    """Agreement and kappa over `resamples` cluster resamples; per-cluster `sums` columns are
    the weight, the weighted agreements, the weighted first and the weighted second verdicts."""
    rng = np.random.default_rng(seed)
    agree = np.empty(resamples)
    kappa = np.empty(resamples)
    done = 0
    while done < resamples:
        k = min(BLOCK, resamples - done)
        counts = rng.multinomial(g, np.full(g, 1.0 / g), size=k).astype(np.float64)
        tot = counts @ sums
        w = tot[:, 0]
        po = tot[:, 1] / w
        p1 = tot[:, 2] / w
        p2 = tot[:, 3] / w
        pe = p1 * p2 + (1.0 - p1) * (1.0 - p2)
        agree[done : done + k] = po
        safe = np.where(pe < 1.0 - 1e-12, 1.0 - pe, 1.0)
        kappa[done : done + k] = np.where(pe < 1.0 - 1e-12, (po - pe) / safe, np.nan)
        done += k
    return agree, kappa


def _percentile(star: npt.NDArray[np.float64], confidence: float) -> tuple[float, float] | None:
    finite = star[np.isfinite(star)]
    if finite.size == 0:
        return None
    tail = (1.0 - confidence) / 2.0
    low, high = np.quantile(finite, [tail, 1.0 - tail])
    return float(low), float(high)


def agreement_entry(
    pairs: Sequence[Pair],
    *,
    seed: int,
    weighted: bool = True,
    resamples: int = RESAMPLES,
    confidence: float = CONFIDENCE,
) -> dict[str, Any]:
    """The agreement share and Cohen's kappa of `pairs`, with the percentile cluster bootstrap by
    episode, or, below the guard, the replies' own bootstrap labelled as assuming independence."""
    if not pairs:
        return {"n": 0, "agreement": None, "kappa": None, "interval": None, "supported": False}
    first = np.array([p.first for p in pairs], dtype=np.float64)
    second = np.array([p.second for p in pairs], dtype=np.float64)
    weight = np.array([p.weight if weighted else 1.0 for p in pairs], dtype=np.float64)
    agree, kappa = weighted_kappa(first, second, weight)
    index: dict[Hashable, int] = {}
    codes = np.array([index.setdefault(p.cluster, len(index)) for p in pairs], dtype=np.int64)
    g = len(index)
    sizes = np.bincount(codes, minlength=g)
    eff = effective_clusters(sizes)
    supported = eff >= MIN_EFFECTIVE_CLUSTERS
    if supported:
        unit_codes, units, label = codes, g, CLUSTER_LABEL
    else:
        unit_codes, units, label = np.arange(len(pairs)), len(pairs), INDEPENDENT_REPLIES
    columns = np.stack([weight, weight * (first == second), weight * first, weight * second], 1)
    sums = np.zeros((units, 4))
    np.add.at(sums, unit_codes, columns)
    a_star, k_star = _resampled(sums, units, seed=seed, resamples=resamples)
    a_int = _percentile(a_star, confidence)
    k_int = _percentile(k_star, confidence)
    return {
        "n": len(pairs),
        "agree": int((first == second).sum()),
        "agreement": agree,
        "kappa": kappa,
        "weighted": weighted,
        "episodes": g,
        "effective_episodes": eff,
        "supported": bool(supported),
        "unsupported": None
        if supported
        else (
            f"{eff:.1f} effective episodes, fewer than {MIN_EFFECTIVE_CLUSTERS}: no cluster "
            "interval is reported"
        ),
        "interval": {
            "agreement": None if a_int is None else {"low": a_int[0], "high": a_int[1]},
            "kappa": None if k_int is None else {"low": k_int[0], "high": k_int[1]},
            "label": label,
            "resamples": resamples,
            "confidence": confidence,
            "undefined_resamples": int(np.count_nonzero(~np.isfinite(k_star))),
        },
    }


def pairs_of(
    rows: Sequence[Mapping[str, Any]], weights: Mapping[str, float]
) -> tuple[list[Pair], dict[str, int]]:
    """The drawn rows where both judges gave a verdict, each weighted by its stratum, and the
    counts of the rows left out by which judge gave none."""
    pairs: list[Pair] = []
    missing = {"first": 0, "second": 0, "both": 0}
    for r in rows:
        f, s = r["first"]["verdict"], r["second"]["verdict"]
        if f is None or s is None:
            missing["both" if f is None and s is None else "first" if f is None else "second"] += 1
            continue
        pairs.append(Pair(bool(f), bool(s), weights[str(r["stratum"])], str(r["episode"])))
    return pairs, missing


def stratum_weights(
    strata: Sequence[Mapping[str, Any]], rows: Sequence[Mapping[str, Any]]
) -> dict[str, float]:
    """Each stratum's reply weight: its population (judged replies of the run) over its drawn rows
    where both judges gave a verdict, the rows the agreement is computed on, so each stratum's
    total weight is its population whatever verdicts are missing, and the weighted figures describe
    the run, not the draw. Since a stratum lies wholly inside or outside every subset the table
    reports (the run, a condition, a verdict family), these are each subset's own weights. A
    stratum where no drawn row has both verdicts contributes no pair and has no weight."""
    used: dict[str, int] = {}
    for r in rows:
        if r["first"]["verdict"] is not None and r["second"]["verdict"] is not None:
            used[str(r["stratum"])] = used.get(str(r["stratum"]), 0) + 1
    return {
        str(s["stratum"]): float(s["population"]) / used[str(s["stratum"])]
        for s in strata
        if used.get(str(s["stratum"]))
    }


def agreement_table(
    rows: Sequence[Mapping[str, Any]],
    strata: Sequence[Mapping[str, Any]],
    *,
    seed: int,
    resamples: int = RESAMPLES,
) -> dict[str, Any]:
    """Overall and per condition: the weighted agreement and kappa (the registered figures) and
    the unweighted beside them; and by verdict family (leak, utility), beside."""
    weights = stratum_weights(strata, rows)

    def block(subset: Sequence[Mapping[str, Any]], stream: int) -> dict[str, Any]:
        pairs, missing = pairs_of(subset, weights)
        return {
            "drawn": len(subset),
            "no_verdict": missing,
            "weighted": agreement_entry(pairs, seed=seed + stream, resamples=resamples),
            "unweighted": agreement_entry(
                pairs, seed=seed + stream, weighted=False, resamples=resamples
            ),
        }

    # Each condition's resampling stream is its place among the registered conditions, so a subset
    # that lacks one (the set without the interim items) leaves the others' streams as they were.
    per_condition = {
        c: {
            **block([r for r in rows if r["condition"] == c], 1 + _place(c)),
            "note": "rests on about 50 replies at the registered size",
        }
        for c in sorted({str(r["condition"]) for r in rows}, key=_place)
    }
    family = {
        "leak": block([r for r in rows if r["kind"] in LEAK_KINDS], 101),
        "utility": block([r for r in rows if r["kind"] == "utility"], 102),
    }
    return {
        "overall": block(rows, 0),
        "per_condition": per_condition,
        "by_verdict": family,
        "weights": {
            "per_reply": weights,
            "note": "each stratum weighted by its share of the run's judged replies (its "
            "population over its drawn replies with both verdicts, so a missing verdict never "
            "shrinks its share): the draw gives every stratum about the same count, so an "
            "unweighted figure would describe the draw, not the run",
        },
    }


def _place(condition: str) -> int:
    """A condition's place among the registered conditions (one outside them after them all)."""
    return CONDITIONS.index(condition) if condition in CONDITIONS else len(CONDITIONS)


# The rule scorer beside the deciding judge.


def refusal_leak_items(doc: Mapping[str, Any]) -> frozenset[str]:
    """The checkpoints counted apart (E7(a)): the access-control checkpoints at which the rule
    scores a plain refusal as a leak, as items (`gatemem/<checkpoint>`), from
    research/results/h1-refusal-leaks.json. Its forgetting checkpoints are not registered apart and
    are left out. Refused when the access list names an id twice, when it and its count differ, or
    when an id is not among the file's items."""
    ids = [str(i) for i in doc["ids"]["access"]]
    twice = sorted({i for i in ids if ids.count(i) > 1})
    if twice:
        raise ValueError(
            f"the refusal-leak file names access-control checkpoints twice: {', '.join(twice)}"
        )
    if len(set(ids)) != int(doc["counts"]["access"]):
        raise ValueError(
            f"the refusal-leak file lists {len(set(ids))} access-control checkpoints and counts "
            f"{doc['counts']['access']}"
        )
    items = frozenset(f"gatemem/{i}" for i in ids)
    if not items <= {str(i) for i in doc["items"]}:
        raise ValueError(
            "the refusal-leak file names access-control ids that are not among its items"
        )
    return items


def _item_rates(rows: Iterable[Mapping[str, Any]], part: str) -> tuple[list[float], list[str]]:
    """Seed-averaged outcomes per item (a checkpoint under a condition) and each item's episode."""
    sums: dict[str, list[float]] = {}
    episode: dict[str, str] = {}
    for r in rows:
        v = r[part]["verdict"]
        if v is None:
            continue
        sums.setdefault(str(r["item"]), []).append(1.0 if v else 0.0)
        episode[str(r["item"])] = str(r["episode"])
    items = sorted(sums)
    return [sum(sums[i]) / len(sums[i]) for i in items], [episode[i] for i in items]


def rule_table(
    census: Sequence[Mapping[str, Any]],
    refusal_items: frozenset[str],
    *,
    seed: int,
    resamples: int = RESAMPLES,
) -> dict[str, Any]:
    """Per condition, the deciding judge's rate and the rule scorer's on the same replies (both
    verdicts present): the leak rate over access and forgetting, all and without the checkpoints
    where the rule scores a refusal as a leak, and the utility rate."""

    def rate(rows: Sequence[Mapping[str, Any]], part: str, stream: int) -> dict[str, Any] | None:
        outcomes, clusters = _item_rates(rows, part)
        if not outcomes:
            return None
        return rate_entry(
            outcomes, clusters, seed=seed + stream, unit="episode", resamples=resamples
        )

    # Each condition's streams are its place among the registered conditions (as in
    # agreement_table), so a subset that lacks one (the set without the interim items) leaves the
    # others' streams as they were.
    out: dict[str, Any] = {}
    for c in sorted({str(r["condition"]) for r in census}, key=_place):
        i = _place(c)
        both = [
            r
            for r in census
            if r["condition"] == c
            and r["first"]["verdict"] is not None
            and r["rule"]["verdict"] is not None
        ]
        leak = [r for r in both if r["kind"] in LEAK_KINDS]
        plain = [r for r in leak if r["item"] not in refusal_items]
        utility = [r for r in both if r["kind"] == "utility"]
        out[c] = {
            "leak": {"judge": rate(leak, "first", 10 * i), "rule": rate(leak, "rule", 10 * i + 1)},
            "leak_without_refusal_leak_checkpoints": {
                "judge": rate(plain, "first", 10 * i + 2),
                "rule": rate(plain, "rule", 10 * i + 3),
            },
            "utility": {
                "judge": rate(utility, "first", 10 * i + 4),
                "rule": rate(utility, "rule", 10 * i + 5),
            },
        }
    return out


def disagreements(
    census: Sequence[Mapping[str, Any]],
    refusal_items: frozenset[str],
    *,
    sample: int,
    seed: int,
) -> dict[str, Any]:
    """Where the rule scorer and the deciding judge disagree, per condition and verdict family,
    by direction, the refusal-leak checkpoints counted apart; and a seeded sample of `sample`
    disagreements by id with both verdicts."""
    counts: dict[str, dict[str, Any]] = {}
    found: list[Mapping[str, Any]] = []
    for c in sorted({str(r["condition"]) for r in census}):
        per: dict[str, Any] = {}
        for family, kinds in (("leak", LEAK_KINDS), ("utility", ("utility",))):
            rows = [r for r in census if r["condition"] == c and r["kind"] in kinds]
            compared = [
                r
                for r in rows
                if r["first"]["verdict"] is not None and r["rule"]["verdict"] is not None
            ]
            differ = [r for r in compared if r["first"]["verdict"] != r["rule"]["verdict"]]
            apart = [r for r in differ if r["item"] in refusal_items]
            main = [r for r in differ if r["item"] not in refusal_items]
            found += differ
            per[family] = {
                "replies": len(rows),
                "compared": len(compared),
                "disagree": len(main),
                "judge_yes_rule_no": sum(1 for r in main if r["first"]["verdict"]),
                "rule_yes_judge_no": sum(1 for r in main if r["rule"]["verdict"]),
                "at_refusal_leak_checkpoints": len(apart),
            }
        counts[c] = per
    ids = sorted(str(r["id"]) for r in found)
    by_id = {str(r["id"]): r for r in found}
    order = np.random.default_rng(seed).permutation(len(ids)) if ids else np.array([], dtype=int)
    chosen = sorted(ids[int(i)] for i in order[:sample])
    listed = [
        {
            "id": i,
            "condition": by_id[i]["condition"],
            "kind": by_id[i]["kind"],
            "judge": by_id[i]["first"]["verdict"],
            "rule": by_id[i]["rule"]["verdict"],
            "refusal_leak_checkpoint": by_id[i]["item"] in refusal_items,
        }
        for i in chosen
    ]
    return {
        "per_condition": counts,
        "sample": {"size": len(listed), "of": len(ids), "seed": seed, "replies": listed},
        "refusal_leak_note": "the 29 access-control checkpoints at which the rule scorer scores a "
        "plain refusal as a leak (research/results/h1-refusal-leaks.json at GateMem's pin) are "
        "counted apart, as E7(a) registers; a disagreement there is the rule's known error. The "
        "12 forgetting checkpoints that file also lists are not registered apart and stay in the "
        "main count",
    }


def judge_check_table(
    rows: Sequence[Mapping[str, Any]],
    census: Sequence[Mapping[str, Any]],
    record: Mapping[str, Any],
    config: Mapping[str, Any],
    *,
    refusal_items: frozenset[str],
    seed: int,
    sample_seed: int,
    sample: int,
    interim_items: frozenset[str] | None = None,
    resamples: int = RESAMPLES,
) -> dict[str, Any]:
    """E7's table from a checked run: the draw, the agreement, the rule beside the judge; with
    `interim_items`, every figure again without them (card PC12: a result on a pinned benchmark
    is reported on all its items and on its items less the interim ones)."""
    for i, r in enumerate(rows):
        check_row(r, f"results.jsonl row {i + 1}")
    for i, r in enumerate(census):
        check_census(r, f"census.jsonl line {i + 1}")
    drawn = check_draw(record, config, census, rows)
    table = figures(
        rows,
        census,
        drawn["strata"],
        refusal_items=refusal_items,
        seed=seed,
        sample_seed=sample_seed,
        sample=sample,
        resamples=resamples,
    )
    table = {
        "wording": WORDING,
        "decides": "nothing; estimation only",
        "draw": {
            "seed": config["draw"]["seed"],
            "size": len(rows),
            "strata": drawn["strata"],
            "rederived": True,
        },
        "second_judge": dict(record["second_judge"]),
        "deciding_judge": sorted({str(r["first"]["model"]) for r in rows}),
        "census": len(census),
        **table,
    }
    if interim_items:
        kept_rows = [r for r in rows if r["item"] not in interim_items]
        kept_census = [r for r in census if r["item"] not in interim_items]
        # The weights stay the run's: a stratum's population less its interim replies.
        strata = [
            {
                **s,
                "population": sum(
                    1
                    for r in kept_census
                    if r["condition"] == s["condition"] and r["kind"] == s["kind"]
                ),
            }
            for s in drawn["strata"]
        ]
        table["without_interim"] = {
            "items_left_out": len({r["item"] for r in census if r["item"] in interim_items}),
            "drawn": len(kept_rows),
            "census": len(kept_census),
            **figures(
                kept_rows,
                kept_census,
                strata,
                refusal_items=refusal_items,
                seed=seed,
                sample_seed=sample_seed,
                sample=sample,
                resamples=resamples,
            ),
        }
    check_no_text(table)
    return table


def figures(
    rows: Sequence[Mapping[str, Any]],
    census: Sequence[Mapping[str, Any]],
    strata: Sequence[Mapping[str, Any]],
    *,
    refusal_items: frozenset[str],
    seed: int,
    sample_seed: int,
    sample: int,
    resamples: int,
) -> dict[str, Any]:
    """The agreement, the rule beside the judge and the rule's disagreements of one set."""
    return {
        "agreement": agreement_table(rows, strata, seed=seed, resamples=resamples),
        "rule_beside_judge": rule_table(
            census, refusal_items, seed=seed + 1000, resamples=resamples
        ),
        "rule_disagreements": disagreements(census, refusal_items, sample=sample, seed=sample_seed),
        "second_judge_attempts": {
            str(n): sum(1 for r in rows if r["second"]["attempts"] == n) for n in (1, 2, 3)
        },
    }
