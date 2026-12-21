"""Card GV23: research/scripts/guard_surfaces.py, on synthetic samples (no bench run)."""

from __future__ import annotations

import json
import subprocess
from collections.abc import Mapping
from pathlib import Path
from typing import Any

import pytest

from scripts import guard_surfaces
from scripts.results_io import REPO, dumps_result, load_config

CONFIG = REPO / "research/configs/guard-surfaces.json"


def figures(mean: float, worst: float) -> dict[str, Any]:
    return {"seconds": 10, "other_mean": mean, "other_worst": worst, "harness_mean": 0.5}


def surface(name: str, *, mean: float = 0.2, worst: float = 0.8, errors: int = 0) -> dict[str, Any]:
    warm = [float(v) for v in range(1, 51)]
    return {
        "record": "surface",
        "surface": name,
        "ready_ms": 400.0,
        "cold_ms": 60.0,
        "warm_ms": warm,
        "server": {
            "guards": 51,
            "warm": {
                "stages": {
                    "served": {
                        "count": 50,
                        "p50_ms": {"above_ms": 1, "at_most_ms": 2},
                        "p99_ms": {"above_ms": 3, "at_most_ms": 5},
                    }
                }
            },
            "cold": {
                "first_after_start": {
                    "stages": {
                        "served": {"count": 1, "p50_ms": {"above_ms": 20, "at_most_ms": 30}}
                    },
                }
            },
        }
        if name != "mcp_stdio"
        else {
            "guards": 51,
            "stages": {"served": {"count": 50, "p50_ms": None, "p99_ms": None}},
        },
        "errors": ["boom"] * errors,
        "quiet": {
            "ok": mean <= 1.0 and worst <= 2.5,
            "before": figures(mean, worst),
            "during": figures(mean, worst),
        },
    }


def samples(
    tmp: Path, records: list[dict[str, Any]], *, allow_loaded: bool = False, end: bool = True
) -> Path:
    header = {
        "record": "guard-surfaces-header",
        "order": [r["surface"] for r in records],
        "machine": {"cpu": "test", "cores": 4},
        "node": "v24.0.0",
        "allow_loaded": allow_loaded,
    }
    lines = [header, *records, *([{"record": "guard-surfaces-end"}] if end else [])]
    path = tmp / "samples.jsonl"
    path.write_text("".join(json.dumps(r) + "\n" for r in lines), encoding="utf-8")
    return path


ALL = ["in_process", "http", "http_key", "mcp_stdio"]


@pytest.fixture
def config() -> dict[str, Any]:
    return load_config(CONFIG)


def test_the_config_names_the_workload_and_the_quiet_limits_by_their_hashes(
    config: Mapping[str, Any],
) -> None:
    limits = guard_surfaces.quiet_limits(config)
    assert limits["path"] == "research/configs/guard-quiet-limits.json"
    assert config["surfaces"] == ALL
    assert config["warm_calls"] == 50


def test_nearest_rank() -> None:
    assert guard_surfaces.nearest_rank([], 0.5) is None
    values = [float(v) for v in range(1, 51)]
    assert guard_surfaces.nearest_rank(values, 0.5) == 25.0
    assert guard_surfaces.nearest_rank(values, 0.99) == 50.0
    assert guard_surfaces.nearest_rank([3.0, 1.0, 2.0], 0.5) == 2.0


def test_a_quiet_clean_run_is_a_result_per_surface(config: dict[str, Any], tmp_path: Path) -> None:
    result = guard_surfaces.build(config, samples(tmp_path, [surface(s) for s in ALL]))
    assert result["is_result"] is True
    assert result["status"] == config["status"]
    http = result["surfaces"]["http"]
    assert http["cold_ms"] == 60.0
    assert http["ready_ms"] == 400.0
    assert http["warm"] == {"calls": 50, "p50_ms": 25.0, "p99_ms": 50.0, "max_ms": 50.0}
    assert http["server"]["cold_served_bucket_ms"] == {"above_ms": 20, "at_most_ms": 30}
    assert http["server"]["warm_served_p50_ms"] == {"above_ms": 1, "at_most_ms": 2}
    # The MCP tool's structured answer has the buckets and no cold time.
    assert result["surfaces"]["mcp_stdio"]["server"]["cold_served_bucket_ms"] is None
    # Byte-stable: the same samples give the same bytes.
    again = guard_surfaces.build(config, samples(tmp_path, [surface(s) for s in ALL]))
    assert dumps_result(again) == dumps_result(result)


def test_a_loaded_surface_makes_the_run_no_result(config: dict[str, Any], tmp_path: Path) -> None:
    records = [surface(s) for s in ALL]
    records[1] = surface("http", mean=14.0, worst=19.0)
    result = guard_surfaces.build(config, samples(tmp_path, records))
    assert result["is_result"] is False
    assert result["status"] == "not quiet: not a result"
    assert result["surfaces"]["http"]["quiet"] is False
    assert result["surfaces"]["http"]["load"]["during_other_mean"] == 14.0


def test_allow_loaded_errors_and_missing_surfaces_are_no_result(
    config: dict[str, Any], tmp_path: Path
) -> None:
    quiet = [surface(s) for s in ALL]
    assert (
        guard_surfaces.build(config, samples(tmp_path, quiet, allow_loaded=True))["is_result"]
        is False
    )
    errored = [surface(s, errors=1 if s == "mcp_stdio" else 0) for s in ALL]
    assert guard_surfaces.build(config, samples(tmp_path, errored))["is_result"] is False
    short = guard_surfaces.build(config, samples(tmp_path, quiet[:2]))
    assert short["is_result"] is False
    assert short["missing_surfaces"] == ["http_key", "mcp_stdio"]


def test_an_unfinished_run_is_refused(config: dict[str, Any], tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="no end record"):
        guard_surfaces.build(config, samples(tmp_path, [surface("http")], end=False))


def test_without_committed_samples_the_row_cannot_be_rerun(tmp_path: Path) -> None:
    code = guard_surfaces.main(
        [
            "--config",
            str(CONFIG),
            "--out",
            str(tmp_path / "out.json"),
            "--samples",
            str(tmp_path / "none.jsonl"),
        ]
    )
    assert code == 1
    assert not (tmp_path / "out.json").exists()


def _fake_bench(records: list[dict[str, Any]], allow_loaded: bool) -> Any:
    def run(args: list[str], **_: Any) -> None:
        out = Path(args[args.index("--out") + 1])
        samples(out.parent, records, allow_loaded=allow_loaded)
        (out.parent / "samples.jsonl").replace(out)

    return run


def test_measure_writes_research_results_only_from_a_quiet_run(
    config: dict[str, Any], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    config = {
        **config,
        "loaded": str(tmp_path / "loaded"),
        "samples": str(tmp_path / "results" / "samples.jsonl"),
        "result": str(tmp_path / "results" / "result.json"),
    }
    loaded = [surface(s) for s in ALL]
    loaded[0] = surface("in_process", mean=16.0, worst=20.0)
    monkeypatch.setattr(subprocess, "run", _fake_bench(loaded, False))
    assert guard_surfaces.measure(CONFIG, config, allow_loaded=False) == 0
    assert not (tmp_path / "results").exists()
    table = json.loads((tmp_path / "loaded" / "table.json").read_text(encoding="utf-8"))
    assert table["status"] == "not quiet: not a result"
    # --allow-loaded never writes a result, quiet or not.
    monkeypatch.setattr(subprocess, "run", _fake_bench([surface(s) for s in ALL], True))
    guard_surfaces.measure(CONFIG, config, allow_loaded=True)
    assert not (tmp_path / "results").exists()
    # A quiet, clean run: its samples beside its result.
    monkeypatch.setattr(subprocess, "run", _fake_bench([surface(s) for s in ALL], False))
    guard_surfaces.measure(CONFIG, config, allow_loaded=False)
    result = json.loads((tmp_path / "results" / "result.json").read_text(encoding="utf-8"))
    assert result["is_result"] is True
    assert (tmp_path / "results" / "samples.jsonl").exists()
