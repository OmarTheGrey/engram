"""H4 at one seed: the TOST's level and power at the size card PC11 runs, over H4's six models.

Usage:
    uv run python research/scripts/h4_power_one_seed.py \\
        --config research/configs/h4-power-one-seed.json \\
        --out research/results/h4-power-one-seed.json

Card PC11 (the lead's amendment of 2026-12-13) runs H4's registered
equivalence test at one seed on 761 items per arm over six models (M1 and
five of its members), where research/results/h4-power.json searched three
arms with three seeds an item. With one seed an item's difference d is -1, 0
or 1, so the composite null is every distribution on {-1, 0, 1} with its mean
on the margin, a one-parameter family; its supremum is found exactly over that
parameter (`_support_sup` on the support {-3/3, 0, 3/3}, each level exact,
`three_point_level`). Power is simulated by the analysis code's own TOST on
every pair of the arms (`power_at`), each cell's seed from the config's seed
and the cell's index (AGENTS.md rule 6).

The decision rule of the amendment: H4's result decides (`decides`) only when
the level found holds at `decision_alpha` and the power at the margin is at
least `target_power` at every cell whose rate is at most `rate_bound`, the
range the registered size claims; otherwise H4 reports estimates with
intervals and decides nothing.
"""

from __future__ import annotations

import argparse
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

from analysis.power import Cell, _support_sup, power_at, round_up
from scripts.results_io import load_config, write_result


def level(items: int, margin: float, alpha: float) -> dict[str, Any]:
    """The largest level over the one-seed composite null, and where it is found."""
    sup, share = _support_sup(items, margin, alpha, -3, 3)
    return {"level": round_up(sup), "share_at": share, "holds": round_up(sup) <= alpha}


def compute(config: Mapping[str, Any]) -> dict[str, Any]:
    margin = float(config["margin"])
    items = int(config["items"])
    alphas = [float(a) for a in config["alphas"]]
    arms = int(config["arms"])
    seeds = int(config["seeds_per_item"])
    if seeds != 1:
        raise ValueError("this script searches the one-seed lattice only")
    levels = {f"{a:g}": level(items, margin, a) for a in alphas}
    cells: list[dict[str, Any]] = []
    index = 0
    for rate in config["rates"]:
        for kappa in config["kappas"]:
            cell = Cell(
                rate=float(rate),
                margin=margin,
                kappa=float(kappa),
                seed_model="independent",
                arms=arms,
                seeds=seeds,
            )
            seed = int(config["seed"]) * 1_000 + index
            index += 1
            power: dict[str, dict[str, float]] = {}
            for a in alphas:
                power[f"{a:g}"] = {
                    str(n): power_at(
                        cell, int(n), simulations=int(config["simulations"]), seed=seed, alpha=a
                    ).power
                    for n in config["sizes"]
                }
            cells.append({"rate": float(rate), "kappa": float(kappa), "power": power})
    decision = f"{float(config['decision_alpha']):g}"
    bound = float(config["rate_bound"])
    claimed = [c for c in cells if c["rate"] <= bound + 1e-12]
    worst = min(claimed, key=lambda c: c["power"][decision][str(items)])
    power_holds = worst["power"][decision][str(items)] >= float(config["target_power"])
    level_holds = bool(levels[decision]["holds"])
    return {
        "name": config["name"],
        "hypothesis": config["hypothesis"],
        "status": config["status"],
        "arms": arms,
        "seeds_per_item": seeds,
        "margin": margin,
        "items": items,
        "alphas": config["alphas"],
        "decision_alpha": config["decision_alpha"],
        "rate_bound": bound,
        "target_power": config["target_power"],
        "simulations": config["simulations"],
        "seed": config["seed"],
        "level": levels,
        "cells": cells,
        "worst_claimed": {
            "rate": worst["rate"],
            "kappa": worst["kappa"],
            "power": worst["power"][decision][str(items)],
        },
        "level_holds": level_holds,
        "power_holds": power_holds,
        "decides": level_holds and power_holds,
    }


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(argv)
    write_result(args.out, compute(load_config(args.config)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
