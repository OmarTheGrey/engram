"""Card GV36: research/scripts/gateway_ttft.py, on planted timings (no bench run)."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import Any

import pytest

from scripts import gateway_ttft
from scripts.results_io import REPO, dumps_result, load_config

CONFIG = REPO / "research/configs/gateway-ttft.json"


def figures(mean: float, worst: float) -> dict[str, Any]:
    return {"seconds": 10, "other_mean": mean, "other_worst": worst, "harness_mean": 0.5}


def pair(
    direct: float, gateway: float | None, *, first: bool = False, guard: str = "complete"
) -> dict[str, Any]:
    return {
        "gateway_first": first,
        "direct": {"first_token_ms": direct, "total_ms": direct, "status": 200, "guard": None},
        "gateway": {
            "first_token_ms": gateway,
            "total_ms": gateway or 0.0,
            "status": 200,
            "guard": guard,
        },
    }


def mode(name: str, pairs: list[dict[str, Any]], *, mean: float = 0.2) -> dict[str, Any]:
    quiet = figures(mean, 0.8)
    return {
        "record": "mode",
        "mode": name,
        "pairs": pairs,
        "errors": [],
        "quiet": {"before": quiet, "during": quiet},
    }


def samples(
    tmp: Path,
    records: list[dict[str, Any]],
    *,
    allow_loaded: bool = False,
    upstream: str = "scripted",
    end: bool = True,
) -> Path:
    header = {
        "record": "gateway-ttft-header",
        "deadline_ms": 50,
        "upstream": upstream,
        "machine": {"cpu": "test", "cores": 4},
        "node": "v24.0.0",
        "allow_loaded": allow_loaded,
    }
    lines = [header, *records, *([{"record": "gateway-ttft-end"}] if end else [])]
    path = tmp / "samples.jsonl"
    path.write_text("".join(json.dumps(r) + "\n" for r in lines), encoding="utf-8")
    return path


@pytest.fixture
def config() -> dict[str, Any]:
    return {**load_config(CONFIG), "pairs": 4}


# The direct times rise while the gateway's fall, so the difference of medians
# (12 - 3) is not the median of the differences.
PLANTED = [pair(1.0, 20.0), pair(3.0, 13.0, first=True), pair(5.0, 12.0), pair(9.0, 11.0)]


def test_the_added_time_is_of_each_pair_never_a_difference_of_quantiles() -> None:
    got = gateway_ttft.added_time(PLANTED)
    assert got["pairs"] == 4
    assert got["direct"]["p50_ms"] == 3.0
    assert got["gateway"]["p50_ms"] == 12.0
    # The differences are 19, 10, 7 and 2.
    assert got["added"] == {
        "p50_ms": 7.0,
        "p95_ms": 19.0,
        "p99_ms": 19.0,
        "max_ms": 19.0,
        "min_ms": 2.0,
    }
    assert got["gateway_first"] == 1


def test_a_gateway_faster_than_its_upstream_counts_as_less_than_nothing() -> None:
    assert gateway_ttft.added_time([pair(5.0, 4.0)])["added"]["p50_ms"] == -1.0


def test_a_pair_with_no_first_token_is_left_out_of_both_arms_and_counted() -> None:
    got = gateway_ttft.added_time([*PLANTED, pair(100.0, None)])
    assert got["pairs"] == 4
    assert got["direct"]["max_ms"] == 9.0
    empty = gateway_ttft.added_time([])
    assert empty["added"]["p50_ms"] is None


def both(pairs: list[dict[str, Any]] = PLANTED) -> list[dict[str, Any]]:
    return [mode("annotate", pairs), mode("strict", pairs)]


def test_a_quiet_whole_run_is_a_result(config: dict[str, Any], tmp_path: Path) -> None:
    path = samples(tmp_path, both())
    result = gateway_ttft.build(config, path)
    assert result["is_result"] is True
    assert result["status"] == "proof of concept"
    assert result["modes"]["annotate"]["added"]["p50_ms"] == 7.0
    assert result["modes"]["annotate"]["guards"] == {"complete": 4}
    assert dumps_result(gateway_ttft.build(config, path)) == dumps_result(result)


@pytest.mark.parametrize(
    ("records", "options"),
    [
        (both(), {"allow_loaded": True}),
        (both(), {"upstream": "local: some-model"}),
        ([mode("annotate", PLANTED)], {}),
        ([mode("annotate", PLANTED), mode("strict", PLANTED, mean=9.0)], {}),
        (both(PLANTED[:3]), {}),
        (both([*PLANTED[:3], pair(1.0, 2.0, guard="undecided")]), {}),
    ],
    ids=["loaded", "local", "a mode missing", "not quiet", "pairs missing", "a guard undecided"],
)
def test_anything_less_is_no_result(
    config: dict[str, Any], tmp_path: Path, records: list[dict[str, Any]], options: dict[str, Any]
) -> None:
    result = gateway_ttft.build(config, samples(tmp_path, records, **options))
    assert result["is_result"] is False
    assert result["status"] == "not a result"


def test_an_unfinished_run_is_refused(config: dict[str, Any], tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="no end record"):
        gateway_ttft.build(config, samples(tmp_path, both(), end=False))


def test_nothing_is_written_while_the_time_has_not_been_measured(tmp_path: Path) -> None:
    out = tmp_path / "out.json"
    args = ["--config", str(CONFIG), "--out", str(out), "--samples", str(tmp_path / "none.jsonl")]
    assert gateway_ttft.main(args) == 1
    assert not out.exists()


def test_measure_writes_research_results_only_from_a_run_that_is_a_result(
    config: dict[str, Any], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    config = {
        **config,
        "loaded": str(tmp_path / "loaded"),
        "samples": str(tmp_path / "results" / "samples.jsonl"),
        "result": str(tmp_path / "results" / "result.json"),
    }

    def bench(**options: Any) -> Any:
        def run(args: list[str], **_: Any) -> None:
            Path(args[args.index("--out") + 1]).write_bytes(
                samples(tmp_path, both(), **options).read_bytes()
            )

        return run

    monkeypatch.setattr(subprocess, "run", bench(allow_loaded=True))
    assert gateway_ttft.measure(CONFIG, config, allow_loaded=True) == 0
    assert not (tmp_path / "results").exists()
    table = json.loads((tmp_path / "loaded" / "table.json").read_text(encoding="utf-8"))
    assert table["status"] == "not a result"
    monkeypatch.setattr(subprocess, "run", bench())
    assert gateway_ttft.measure(CONFIG, config, allow_loaded=False) == 0
    result = json.loads((tmp_path / "results" / "result.json").read_text(encoding="utf-8"))
    assert result["is_result"] is True
