"""Card PC13, fourth pass: the coverage of the registered intervals, and the threshold T.

Usage:
    uv run python research/scripts/interval_coverage.py \\
        --config research/configs/interval-coverage.json \\
        --out research/results/h1-interval-coverage.json

The registered rule (`research/analysis/cluster.py`): when fewer than T clusters hold an
event, or fewer than T hold a non-event, a rate's registered interval is the cluster-level
bound (the Wilson interval at the observed rate on Kish's effective number of clusters);
otherwise it is the envelope of the Wilson interval on the items and the cluster percentile
bootstrap. A paired difference likewise: fewer than T clusters holding a non-zero difference,
the cluster-level bound (Tango's score interval on the effective number of clusters);
otherwise the envelope of the cluster BCa interval and Tango's interval on the items.

T is not chosen by hand. Over a grid of rates, within-cluster correlations and the
thesis's three designs, beta-binomial outcomes are simulated (a cluster's probability drawn
from a beta with the cell's mean and intra-class correlation, its items Bernoulli on it),
seeded per cell; each trial's intervals are computed once and the rule evaluated at every
candidate T. T is the smallest candidate whose registered interval covers the true value in
at least `target` of the trials of every cell; if none does, the rule is the cluster-level
bound always (recorded as `always_bound`). With 500 trials the simulation's standard error
on a coverage of 0.95 is under 0.01. The bootstrap uses `resamples` per trial (the
registered runs use 10,000), a stated economy. No model is called.
"""

from __future__ import annotations

import argparse
import math
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

import numpy as np

from analysis.cluster import cluster_paired, cluster_rate
from scripts.results_io import load_config, write_result


def design_sizes(spec: Mapping[str, Any], rng: np.random.Generator) -> np.ndarray:
    sizes = [int(s) for s in spec["sizes"]]
    if len(sizes) == 1:
        return np.full(int(spec["clusters"]), sizes[0])
    return rng.choice(sizes, size=int(spec["clusters"]))


def beta_binomial(
    rate: float, icc: float, sizes: np.ndarray, rng: np.random.Generator
) -> np.ndarray:
    a = rate * (1.0 / icc - 1.0)
    b = (1.0 - rate) * (1.0 / icc - 1.0)
    p = rng.beta(a, b, size=sizes.size)
    return (rng.random(int(sizes.sum())) < np.repeat(p, sizes)).astype(np.float64)


def _covers(low: float | None, high: float | None, truth: float) -> bool:
    return low is not None and high is not None and low - 1e-12 <= truth <= high + 1e-12


def rate_cell(
    rate: float,
    icc: float,
    sizes: np.ndarray,
    trials: int,
    resamples: int,
    candidates: Sequence[int],
    seed: list[int],
) -> dict[str, Any]:
    rng = np.random.default_rng(seed)
    clusters = np.repeat(np.arange(sizes.size), sizes)
    hits = {"wilson": 0, "bootstrap": 0, "envelope": 0, "bound": 0}
    rule = dict.fromkeys(candidates, 0)
    for _ in range(trials):
        y = beta_binomial(rate, icc, sizes, rng)
        r = cluster_rate(
            y,
            clusters,
            seed=int(rng.integers(2**31)),
            unit="cluster",
            resamples=resamples,
            min_effective=0,
        )
        env = _covers(r.envelope_low, r.envelope_high, rate)
        bound = _covers(r.cluster_bound_low, r.cluster_bound_high, rate)
        hits["wilson"] += _covers(r.wilson_low, r.wilson_high, rate)
        hits["bootstrap"] += _covers(r.bootstrap_low, r.bootstrap_high, rate)
        hits["envelope"] += env
        hits["bound"] += bound
        few_by = min(r.event_clusters, r.non_event_clusters)
        for k in candidates:
            rule[k] += bound if few_by < k else env
    return {
        "rate": rate,
        "correlation": icc,
        "coverage": {k: round(v / trials, 6) for k, v in hits.items()},
        "rule": {str(k): round(v / trials, 6) for k, v in rule.items()},
    }


def paired_cell(
    px: float,
    py: float,
    icc: float,
    sizes: np.ndarray,
    trials: int,
    resamples: int,
    candidates: Sequence[int],
    seed: list[int],
) -> dict[str, Any]:
    rng = np.random.default_rng(seed)
    clusters = np.repeat(np.arange(sizes.size), sizes)
    truth = px - py
    hits = {"item": 0, "bootstrap": 0, "envelope": 0, "bound": 0}
    rule = dict.fromkeys(candidates, 0)
    for _ in range(trials):
        d = beta_binomial(px, icc, sizes, rng) - beta_binomial(py, icc, sizes, rng)
        r = cluster_paired(
            d,
            clusters,
            seed=int(rng.integers(2**31)),
            unit="cluster",
            resamples=resamples,
            min_effective=0,
            test=False,
        )
        env = _covers(r.envelope_low, r.envelope_high, truth)
        bound = _covers(r.cluster_bound_low, r.cluster_bound_high, truth)
        hits["item"] += _covers(r.item_low, r.item_high, truth)
        hits["bootstrap"] += _covers(r.bootstrap_low, r.bootstrap_high, truth)
        hits["envelope"] += env
        hits["bound"] += bound
        for k in candidates:
            rule[k] += bound if r.event_clusters < k else env
    return {
        "rates": [px, py],
        "correlation": icc,
        "coverage": {k: round(v / trials, 6) for k, v in hits.items()},
        "rule": {str(k): round(v / trials, 6) for k, v in rule.items()},
    }


def choose(cells: Sequence[Mapping[str, Any]], candidates: Sequence[int], target: float) -> Any:
    for k in candidates:
        if all(c["rule"][str(k)] >= target for c in cells):
            return k
    return "always_bound"


def gatemem_widths(spec: Mapping[str, Any], t: Any, resamples: int, seed: int) -> dict[str, Any]:
    """At GateMem's shape, with events in k clusters (one each), the registered interval's width.

    With a threshold T, k = T - 1 and T, either side of the step. With none (`always_bound`),
    the bound and the envelope beside it at k = 4, 5, 10 and 30, so the cost of the bound in
    width is stated.
    """
    g, m = int(spec["clusters"]), int(spec["size"])
    clusters = np.repeat(np.arange(g), m)
    ks = (t - 1, t) if isinstance(t, int) else (4, 5, 10, 30)
    out: dict[str, Any] = {"t": t, "items": g * m, "clusters": g}
    for k in ks:
        y = np.zeros(g * m)
        y[np.arange(k) * m] = 1.0
        r = cluster_rate(y, clusters, seed=seed, unit="episode", resamples=resamples)
        assert r.envelope_low is not None and r.envelope_high is not None
        bound = (not isinstance(t, int)) or k < t
        out[f"events_in_{k}_clusters"] = {
            "registered": "cluster-level bound" if bound else "envelope",
            "bound": [round(r.cluster_bound_low, 6), round(r.cluster_bound_high, 6)],
            "bound_width": round(r.cluster_bound_high - r.cluster_bound_low, 6),
            "envelope": [round(r.envelope_low, 6), round(r.envelope_high, 6)],
            "envelope_width": round(r.envelope_high - r.envelope_low, 6),
        }
    return out


def compute(config: Mapping[str, Any]) -> dict[str, Any]:
    seed = int(config["seed"])
    trials = int(config["trials"])
    resamples = int(config["resamples"])
    candidates = [int(k) for k in config["candidates"]]
    target = float(config["target"])
    rate_cells: list[dict[str, Any]] = []
    paired_cells: list[dict[str, Any]] = []
    for di, (name, spec) in enumerate(sorted(config["designs"].items())):
        sizes = design_sizes(spec, np.random.default_rng([seed, di, 0]))
        for ri, rate in enumerate(config["rates"]):
            for ci, icc in enumerate(config["correlations"]):
                cell = rate_cell(
                    float(rate),
                    float(icc),
                    sizes,
                    trials,
                    resamples,
                    candidates,
                    [seed, di, 1, ri, ci],
                )
                rate_cells.append({"design": name, **cell})
        for pi, (px, py) in enumerate(config["paired"]["pairs"]):
            for ci, icc in enumerate(config["paired"]["correlations"]):
                cell = paired_cell(
                    float(px),
                    float(py),
                    float(icc),
                    sizes,
                    trials,
                    resamples,
                    candidates,
                    [seed, di, 2, pi, ci],
                )
                paired_cells.append({"design": name, **cell})
    t_rate = choose(rate_cells, candidates, target)
    t_paired = choose(paired_cells, candidates, target)

    def registered(c: Mapping[str, Any], t: Any) -> float:
        return float(c["coverage"]["bound"] if t == "always_bound" else c["rule"][str(t)])

    return {
        "name": config["name"],
        "card": config["card"],
        "hypothesis": config["hypothesis"],
        "status": "simulation",
        "decides": False,
        "seed": seed,
        "trials": trials,
        "resamples": resamples,
        "target": target,
        "simulation_se_at_0_95": round(math.sqrt(0.95 * 0.05 / trials), 6),
        "candidates": candidates,
        "t_rate": t_rate,
        "t_paired": t_paired,
        "worst_rate_cell": min(rate_cells, key=lambda c: registered(c, t_rate)),
        "worst_paired_cell": min(paired_cells, key=lambda c: registered(c, t_paired)),
        "worst_bound_rate_cell": min(rate_cells, key=lambda c: c["coverage"]["bound"]),
        "rate_cells": rate_cells,
        "paired_cells": paired_cells,
        "gatemem_widths": gatemem_widths(config["gatemem_widths"], t_rate, 10_000, seed),
    }


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(argv)
    result = compute(load_config(args.config))
    write_result(args.out, result)
    print(
        f"interval-coverage: T for rates {result['t_rate']}, for differences {result['t_paired']}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
