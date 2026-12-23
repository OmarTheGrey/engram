"""engram guard stats --slo agrees with card GV2's rule (card GV23's fix pass).

The server's statistics set each stage's median beside its proposed share and
the served time's median and p99 against the level, as card GV2's table does
(research/scripts/perf_budget.py: work_rows' times_proposed for the stages,
verdict_of's interval rule for the level). fixtures/guard-stats/slo-agreement.json
holds cases both sides read: packages/server/test/guard-stats.test.ts checks the
statistics' verdicts against its expectations, and this test checks that
perf_budget.py's own functions reach the same ones on the same samples.
"""

from __future__ import annotations

import json
import math
from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np
import pytest

from scripts import perf_budget
from scripts.results_io import REPO

FIXTURE = REPO / "fixtures" / "guard-stats" / "slo-agreement.json"
STAGES = ("resolve", "fetch", "filter", "rank", "record")
QUIET = {"seconds": 10, "other_mean": 0.0, "other_worst": 0.0}
LIMITS = {"other_cores_mean_max": 1, "other_cores_worst_second_max": 2.5}


def load() -> dict[str, Any]:
    loaded: dict[str, Any] = json.loads(FIXTURE.read_text(encoding="utf-8"))
    return loaded


def expand(pairs: Sequence[Sequence[float]]) -> list[float]:
    """[milliseconds, how many] pairs as one value a guard, in order."""
    return [float(v) for v, n in pairs for _ in range(int(n))]


def probe(case: Mapping[str, Any]) -> dict[str, Any]:
    """A probe record as card GV2's harness writes one, holding the case's stage samples."""
    stages = {s: expand(case["stages"][s]) for s in STAGES}
    n = len(stages["resolve"])
    return {
        "backend": "sqlite",
        "size": 100,
        "history": 0,
        "calls": n,
        "quiet": {"ok": True, "before": QUIET, "during": QUIET},
        "guards": {
            **{f"{s}_ms": stages[s] for s in STAGES},
            "service_ms": expand(case["served"]),
            "rows": [1] * n,
            "statements": [1] * n,
        },
        "writes": {"service_ms": [1.0], "outcome": ["completed"]},
        "route_ms": [1.0] * n,
        "capacity": 100.0,
        "export": {"on_ms": [1.0, 1.0], "off_ms": [1.0, 1.0]},
        "adoption": None,
        "errors": [],
    }


def config(budget: Mapping[str, Any]) -> dict[str, Any]:
    return {
        "guard": {
            "stages_ms": dict(budget["stages_ms"]),
            "level": {"p50_ms": budget["p50_ms"], "p99_ms": budget["p99_ms"]},
            "protocol": {"bootstrap": {"seed": 1}},
        }
    }


def level_verdict(level: Mapping[str, Any], p50: float, p99: float) -> str:
    """verdict_of on a cell whose intervals are the points themselves."""
    cell = {
        "status": "measured",
        "quiet": True,
        "latency": {"p50_interval_ms": [p50, p50], "p99_interval_ms": [p99, p99]},
    }
    return perf_budget.verdict_of(level, cell, None)


def test_the_fixtures_budget_is_the_registered_one() -> None:
    registered = json.loads(
        (REPO / "research" / "configs" / "perf-budget.json").read_text(encoding="utf-8")
    )["guard"]
    budget = load()["budget"]
    assert budget["stages_ms"] == {s: registered["stages_ms"][s] for s in STAGES}
    assert budget["p50_ms"] == registered["level"]["p50_ms"]
    assert budget["p99_ms"] == registered["level"]["p99_ms"]


def bucket_of(bounds: Sequence[float], value: float, limit: float) -> tuple[float, float]:
    """The statistics' bucket holding `value`, as an interval verdict_of reads.

    A bucket holds what is above its lower bound and at most its upper, so a
    lower bound equal to the limit is taken just above it (every guard in the
    bucket is over the limit); above the last bound the upper is infinite.
    """
    index = next((i for i, b in enumerate(bounds) if value <= b), len(bounds))
    lo = 0.0 if index == 0 else float(bounds[index - 1])
    hi = float(bounds[index]) if index < len(bounds) else float("inf")
    return (math.nextafter(lo, math.inf) if lo == limit else lo, hi)


WORDS = {
    perf_budget.NOT_CONFIRMED: "within",
    "missed": "over",
    "inconclusive": "spans",
    "insufficient": "too_few",
}


def bucket_verdict(
    level: Mapping[str, Any], quantile: str, interval: tuple[float, float], enough: bool
) -> str:
    """verdict_of on one percentile's bucket; the other percentile's interval at 0 cannot miss."""
    if not enough:
        cell: dict[str, Any] = {"status": "insufficient", "quiet": True}
    else:
        intervals = {"p50_interval_ms": [0.0, 0.0], "p99_interval_ms": [0.0, 0.0]}
        intervals[f"{quantile}_interval_ms"] = list(interval)
        cell = {"status": "measured", "quiet": True, "latency": intervals}
    return WORDS[perf_budget.verdict_of(level, cell, None)]


def test_the_fixture_exercises_every_verdict() -> None:
    fixture = load()
    seen = {v for c in fixture["cases"] for v in c["expect"].values()}
    assert seen == {"within", "over", "spans", "too_few"}
    assert any("budget" in c for c in fixture["cases"])


@pytest.mark.parametrize("case", load()["cases"], ids=lambda c: c["name"])
def test_perf_budget_reaches_the_fixtures_verdicts(case: Mapping[str, Any]) -> None:
    fixture = load()
    budget = case.get("budget", fixture["budget"])
    bounds = fixture["buckets_ms"]
    needs = fixture["needs"]
    [row] = perf_budget.work_rows(config(budget), [probe(case)], LIMITS)
    n = len(expand(case["served"]))
    for s in STAGES:
        times = row["stages"][s]["times_proposed"]
        share = float(budget["stages_ms"][s])
        expected = case["expect"][s]
        # work_rows' point: within or over, decided where the bucket rule decides.
        if expected in ("within", "over"):
            assert ("within" if times <= 1 else "over") == expected, s
        # The median's bucket against the share, by verdict_of's interval rule.
        stage_level = {"p50_ms": share, "p99_ms": math.inf}
        interval = bucket_of(bounds, times * share, share)
        assert bucket_verdict(stage_level, "p50", interval, n >= needs["p50"]) == expected, s
    level = config(budget)["guard"]["level"]
    served = np.asarray(expand(case["served"]))
    p50, p99 = perf_budget._quantiles(served, (50.0, 99.0))
    for quantile, point in (("p50", p50), ("p99", p99)):
        expected = case["expect"][f"served_{quantile}"]
        limit = float(level[f"{quantile}_ms"])
        enough = n >= needs[quantile]
        # The point, as verdict_of judges a cell whose intervals are the points.
        if expected in ("within", "over"):
            pair = (point, 0.0) if quantile == "p50" else (0.0, point)
            assert WORDS[level_verdict(level, *pair)] == expected, quantile
        # The bucket holding it, as the statistics judge it.
        verdict = bucket_verdict(level, quantile, bucket_of(bounds, point, limit), enough)
        assert verdict == expected, quantile
