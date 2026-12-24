"""Card GV6's durability table (research/scripts/durability.py) on planted samples files.

No wall-clock run: the samples are written here in card GV2's record shape (a guard-header and
guard-run records), so the summary, its floors, its refusals and the survival table are checked
offline. packages/core/test/db/snapshot.test.ts holds core's SURVIVES equal to the config's.
"""

from __future__ import annotations

import json
import shutil
from pathlib import Path
from typing import Any

import pytest

from scripts import durability
from scripts.results_io import REPO, load_config

CONFIG = REPO / "research/configs/durability.json"


def _root(tmp_path: Path) -> Path:
    target = tmp_path / "research/configs/guard-workload.json"
    target.parent.mkdir(parents=True)
    shutil.copyfile(REPO / "research/configs/guard-workload.json", target)
    return tmp_path


def _run(
    index: int, latencies: list[float], record: list[float], backend: str = "sqlite"
) -> dict[str, Any]:
    n = len(latencies)
    return {
        "record": "guard-run",
        "backend": backend,
        "size": 100000,
        "history": 100000,
        "rate": 20,
        "run": index,
        "status": "complete",
        "guards": {
            "intended_ms": [float(i) for i in range(n)],
            "arrived_ms": [float(i) + lat for i, lat in enumerate(latencies)],
            "outcome": ["ok"] * n,
            "record_ms": record,
        },
    }


def _samples(
    root: Path, name: str, mode: str | None, runs: list[dict[str, Any]], workload: str | None = None
) -> None:
    config = load_config(CONFIG)
    header = {
        "record": "guard-header",
        "workload_sha256": workload or config["workload"]["sha256"],
        "overrides": {} if mode is None else {"durability": mode},
        "backends": {"sqlite": {"durability": mode or "full"}},
    }
    path = root / config["samples"][name]
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(json.dumps(r) for r in [header, *runs]) + "\n", "utf8")


def test_every_mode_not_yet_measured_is_said_so_with_its_survival_row(tmp_path: Path) -> None:
    result = durability.compute(load_config(CONFIG), _root(tmp_path))
    assert [(m["backend"], m["mode"], m["status"]) for m in result["modes"]] == [
        ("sqlite", "full", "not measured"),
        ("sqlite", "normal", "not measured"),
        ("postgres", "full", "not measured"),
        ("postgres", "normal", "not measured"),
    ]
    for m in result["modes"]:
        assert m["survives"]["application_crash"] is True
        assert m["survives"]["power_loss"] is (m["mode"] == "full")
        assert "p50_ms" not in json.dumps(m)


def test_a_measured_mode_gives_p50_and_p99_of_the_open_loop_latency_and_the_record_stage(
    tmp_path: Path,
) -> None:
    root = _root(tmp_path)
    # Five runs of 2,000 guards: latency 1 to 100 ms in equal shares, record stage a tenth.
    lat = [float(1 + (i % 100)) for i in range(2000)]
    _samples(
        root, "sqlite-normal", "normal", [_run(r, lat, [x / 10 for x in lat]) for r in range(5)]
    )
    result = durability.compute(load_config(CONFIG), root)
    normal = next(m for m in result["modes"] if (m["backend"], m["mode"]) == ("sqlite", "normal"))
    assert normal["status"] == "measured"
    assert (normal["guards"], normal["runs"]) == (10000, 5)
    assert normal["latency"]["p50_ms"] == 50.0
    assert normal["latency"]["p99_ms"] == 99.0
    assert normal["record_stage"]["p99_ms"] == 9.9
    lo, hi = normal["latency"]["p99_interval_ms"]
    assert lo <= 99.0 <= hi
    assert normal["samples_sha256"]
    # A run under another backend or cell, or overloaded, is not counted.
    assert normal["backend_info"] == {"durability": "normal"}


def test_too_few_samples_or_runs_is_insufficient_never_a_number(tmp_path: Path) -> None:
    root = _root(tmp_path)
    lat = [5.0] * 3000
    _samples(root, "sqlite-full", None, [_run(r, lat, lat) for r in range(4)])
    full = durability.compute(load_config(CONFIG), root)["modes"][0]
    assert full == {
        **{
            k: full[k]
            for k in (
                "backend",
                "mode",
                "setting",
                "survives",
                "samples",
                "samples_sha256",
                "backend_info",
            )
        },
        "status": "insufficient",
        "guards": 12000,
        "runs": 4,
    }


def test_a_file_of_another_mode_or_workload_is_refused(tmp_path: Path) -> None:
    root = _root(tmp_path)
    _samples(root, "sqlite-normal", "full", [])
    with pytest.raises(ValueError, match="measured under durability full, not normal"):
        durability.compute(load_config(CONFIG), root)
    _samples(root, "sqlite-normal", "normal", [], workload="0" * 64)
    with pytest.raises(ValueError, match="another workload"):
        durability.compute(load_config(CONFIG), root)


def test_the_survival_table_must_state_both_columns_as_booleans(tmp_path: Path) -> None:
    config = load_config(CONFIG)
    config["survives"]["sqlite"]["normal"] = {"application_crash": True}
    with pytest.raises(ValueError, match=r"survives\.sqlite\.normal"):
        durability.compute(config, _root(tmp_path))
