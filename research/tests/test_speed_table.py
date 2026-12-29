"""Card GV59b: packages/perf/baseline/speed_table.py, on made-up samples and the committed ones."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

import pytest
import speed_table

from scripts.results_io import REPO, dumps_result, load_config

CONFIG = REPO / "packages/perf/baseline/speed-budget.json"
SUPPORT = {"p50": 3, "p95": 20, "p99": 100}


def cell(entry: str, samples: list[float], **more: Any) -> dict[str, Any]:
    out = {
        "record": "cell",
        "entry": entry,
        "surface": entry.split("/")[0],
        "class": "command",
        "frozen": None,
        "size": "middle",
        "backend": "sqlite",
        "store": "files",
        "until": "its end",
        "samples_ms": samples,
        "load": {"seconds": 5, "other_mean": 0.2, "other_worst": 0.8, "quiet": True},
        "took_s": 1,
        **more,
    }
    return {"key": f"{entry} | {out['backend']}", **out}


def write(path: Path, records: list[dict[str, Any]]) -> Path:
    header = {"record": "header", "plan": "reduced", "identity": {"node": "v", "cores": 32}}
    header["identity"] |= {"cpu": "a processor", "os": "an os"}  # type: ignore[operator]
    text = "\n".join(json.dumps(r) for r in [header, *records]) + "\n"
    path.write_text(text, encoding="utf-8")
    return path


def test_a_percentile_is_shown_only_from_enough_samples() -> None:
    assert speed_table.figures([], SUPPORT) is None
    assert speed_table.figures([5, 9], SUPPORT) == {"n": 2, "worst_ms": 9}
    assert speed_table.figures([5, 9, 7], SUPPORT) == {"n": 3, "p50_ms": 7, "worst_ms": 9}
    twenty = speed_table.figures([float(i) for i in range(1, 21)], SUPPORT)
    assert twenty is not None and "p95_ms" in twenty and "p99_ms" not in twenty
    hundred = speed_table.figures([float(i) for i in range(1, 101)], SUPPORT)
    assert hundred is not None and hundred["p99_ms"] == pytest.approx(99.01)


def test_a_verdict_says_no_more_than_the_samples() -> None:
    limits = {"p95": 500.0}
    assert speed_table.judge(limits, [400.0] * 20, SUPPORT) == ("within", 0.0)
    assert speed_table.judge(limits, [400.0] * 18 + [900.0] * 2, SUPPORT) == ("over", 400.0)
    # The 95th is at least the median, so few samples can be over and never within.
    assert speed_table.judge(limits, [600.0, 700.0, 800.0], SUPPORT) == ("over", 200.0)
    assert speed_table.judge(limits, [1.0] * 5, SUPPORT) == ("undecided", 0.0)
    assert speed_table.judge({}, [1.0], SUPPORT) == ("no limit", None)
    guard = {"p50": 10.0, "p99": 50.0}
    assert speed_table.judge(guard, [5.0] * 97 + [80.0] * 3, SUPPORT)[0] == "over"
    assert speed_table.judge(guard, [5.0] * 20, SUPPORT)[0] == "undecided"


def test_the_config_holds_the_budgets_of_the_inventory() -> None:
    """The limits are written in two languages; the listing's own JSON says the one the code has."""
    config = load_config(CONFIG)
    text = (REPO / "packages/perf/src/budgets.ts").read_text(encoding="utf-8")
    for name, limits in config["limits_ms"].items():
        at = text.index(f'\n  "{name}": {{' if "-" in name else f"\n  {name}: {{")
        block = text[at : text.index("\n  },", at)]
        said = block[block.index("limits: {") : block.index("}", block.index("limits: {"))]
        assert said.count("_ms") == len(limits), name
        for p, ms in limits.items():
            assert f"{p}_ms: {ms}" in said, name
        for key, words in config["budgets"][name].items():
            assert f'{key}: "{words}"' in block, name
    assert set(config["budgets"]) == set(config["limits_ms"])
    stats = (REPO / "packages/perf/src/run/stats.ts").read_text(encoding="utf-8")
    support = ", ".join(f"{k}: {v}" for k, v in config["support"].items())
    assert f"SUPPORT = {{ {support} }}" in stats


def test_the_ranking_is_time_lost_an_entry_once_and_frozen_apart(tmp_path: Path) -> None:
    config = load_config(CONFIG)
    breakdown = {
        "wall_ms": 1000,
        "causes": {"module loading": 700, "SQL": 100, "waiting": 200},
        "top": [],
        "under": [{"at": "packages/cli/src/run.ts:74 run", "ms": 500}],
    }
    samples = write(
        tmp_path / "s.jsonl",
        [
            cell("hook/claude-code", [700.0] * 20, **{"class": "hook"}, breakdown=breakdown),
            cell("cli/read", [16000.0] * 3),
            cell("cli/read", [1500.0] * 5, backend="postgres"),
            cell("cli/policy", [100.0] * 20),
            cell("cli/twin ask", [2000.0], frozen="twin"),
            {"record": "refused", "key": "x", "entry": "cli/x", "why": "exit 2", "took_s": 1}
            | {"size": "middle", "backend": "sqlite", "store": None},
        ],
    )
    result = speed_table.build(config, samples)
    govern = result["ranked"]["govern"]
    assert [(r["entry"], r["backend"]) for r in govern] == [
        ("cli/read", "sqlite"),
        ("hook/claude-code", "sqlite"),
    ]
    assert govern[1]["time_lost_s"] == pytest.approx(200 * 1500 / 1000)
    assert govern[1]["main_cause"]["cause"] == "module loading"
    assert [r["entry"] for r in result["ranked"]["frozen"]] == ["cli/twin ask"]
    assert result["verdicts"]["govern"] == {"over": 3, "within": 1}
    assert result["refused"][0]["why"] == "exit 2"
    assert dumps_result(result) == dumps_result(speed_table.build(config, samples))


def test_a_cause_names_only_a_function_it_was_in() -> None:
    """A caller's time holds every cause beneath it, so most of it may be another's."""
    at = "packages/core/src/ingest.ts:182 compile"
    old = {
        "wall_ms": 2100,
        "causes": {"module loading": 1500, "SQL": 300, "schema checks": 260, "waiting": 40},
        "under": [
            {"at": "packages/cli/src/run.ts:74 run", "ms": 1600},
            {"at": at, "ms": 500},
        ],
    }
    # Of run's 1,600 ms the other causes can be 560 at most, and of the other's 500 all of it.
    cause = speed_table.main_cause(old)
    assert cause is not None
    assert (cause["cause"], cause["at"]) == ("module loading", "packages/cli/src/run.ts:74 run")
    assert speed_table.main_cause({**old, "under": old["under"][1:]})["at"] is None  # type: ignore[index]
    # One that kept them by cause says it outright.
    new = {**old, "by": {"SQL": [{"at": at, "ms": 300}], "module loading": []}}
    assert speed_table.main_cause(new)["at"] is None  # type: ignore[index]
    new["by"] = {"module loading": [{"at": at, "ms": 900}]}
    assert speed_table.main_cause(new)["at"] == at  # type: ignore[index]


def test_waiting_is_said_as_waiting() -> None:
    held = {"wall_ms": 100, "causes": {"waiting": 99, "SQL": 1}, "under": [{"at": "a", "ms": 1}]}
    cause = speed_table.main_cause(held)
    assert cause is not None
    assert (cause["cause"], cause["at"]) == ("waiting", None)
    assert cause["share"] == pytest.approx(0.99)


def test_whole_log_work_is_held_to_its_first_output(tmp_path: Path) -> None:
    whole = {"class": "whole"}
    samples = [
        cell("cli/log verify", [9000.0] * 3, **whole, first_ms=[400.0] * 3),
        cell("cli/log seal", [9000.0] * 3, **whole, first_ms=[8000.0] * 3),
        cell("plane/x", [700.0] * 3, **whole),
        cell("cli/a", [9.0] * 20),
    ]
    page = speed_table.document(
        speed_table.build(load_config(CONFIG), write(tmp_path / "s.jsonl", samples))
    )
    said = page["first-output"].splitlines()
    assert said[0].startswith("2 of the 3 rows give their first output later than 500 ms")
    assert said[4].startswith("| `cli/log seal` | sqlite, files | 8,000 | over | 9,000 |")
    assert "| 400 | within | 9,000 |" in page["first-output"]
    assert "first output over" in page["rows"]
    assert "150 ms over Node's own start is the aim" in page["budgets"]
    assert "| guard |" in page["budgets"] and "| 10 |  | 50 |" in page["budgets"]


def test_what_was_taken_again_says_so_and_beside_what(tmp_path: Path) -> None:
    busy = {"seconds": 5, "other_mean": 9.0, "other_worst": 12.0, "quiet": False}
    late = cell("cli/b", [1.0] * 20, load=busy, harness="h", beyond={"policies": "p"})
    records = [cell("cli/a", [1.0] * 20), late]
    result = speed_table.build(load_config(CONFIG), write(tmp_path / "s.jsonl", records))
    said = speed_table.document(result)["condition"]
    assert "1 cells were taken again once the run was done" in said
    assert "beside 9.0 cores of other work on average where the rest had 0.2" in said


def test_a_run_beside_other_work_never_says_it_was_quiet(tmp_path: Path) -> None:
    config = load_config(CONFIG)
    busy = {"seconds": 5, "other_mean": 6.0, "other_worst": 12.0, "quiet": True}
    records = [cell("cli/a", [1.0] * 20), cell("cli/b", [1.0] * 20, load=busy)]
    result = speed_table.build(config, write(tmp_path / "s.jsonl", records))
    assert result["quiet"]["quiet_cells"] == 1
    assert result["quiet"]["run_is_quiet"] is False
    condition = speed_table.document(result)["condition"]
    assert "in use, never a quiet run: 1 of 2 cells" in condition


def test_a_samples_file_with_a_cell_twice_or_no_header_is_refused(tmp_path: Path) -> None:
    twice = write(tmp_path / "s.jsonl", [cell("cli/a", [1.0]), cell("cli/a", [2.0])])
    with pytest.raises(ValueError, match="twice"):
        speed_table.read_samples(twice)
    bare = tmp_path / "bare.jsonl"
    bare.write_text(json.dumps(cell("cli/a", [1.0])) + "\n", encoding="utf-8")
    with pytest.raises(ValueError, match="not a header"):
        speed_table.read_samples(bare)


def test_what_a_word_and_a_partition_add() -> None:
    def record(partitions: int, words: int, ms: float) -> dict[str, Any]:
        return {
            "record": "partitions",
            "key": f"{partitions} {words}",
            "size": "middle",
            "backend": "sqlite",
            "partitions": partitions,
            "words": words,
            "samples_ms": [ms] * 3,
            "counts": {"statements": 1, "rows": 1},
            "load": {},
        }

    rows = speed_table.partitions({"support": SUPPORT}, [record(4, 5, 10.0), record(4, 1, 2.0)])
    assert [r["words"] for r in rows] == [1, 5]
    assert "ms_a_word" not in rows[0]
    assert rows[1]["ms_a_word"] == pytest.approx(2.0)


def test_every_entry_has_a_frequency_that_says_why() -> None:
    rules = load_config(CONFIG)["frequency"]["rules"]
    assert speed_table.frequency(rules, "hook/claude-code")["per_day"] == 1500
    assert speed_table.frequency(rules, "hook/claude-code#blocked")["per_day"] == 50
    assert speed_table.frequency(rules, "cli/anything at all")["match"] == ""
    assert all(r["why"] and r["per_day"] > 0 for r in rules)


def test_the_page_has_a_place_for_every_part() -> None:
    names = "condition ranked ranked-frozen frequency partitions refused rows rows-frozen yet took"
    parts = dict.fromkeys([*names.split(), "budgets", "first-output"], "x")
    page = (REPO / "docs/speed.md").read_text(encoding="utf-8")
    filled = speed_table.fill_document(page, parts)
    assert filled.count("-->\nx\n<!--") == len(parts)
    with pytest.raises(ValueError, match="no part other"):
        speed_table.fill_document(page, {"other": "x"})


def test_a_number_from_one_sample_says_so_wherever_it_ranks(tmp_path: Path) -> None:
    config = load_config(CONFIG)
    samples = [
        cell("mcp/agent/memory_approve", [117000.0], **{"class": "served"}),
        cell("cli/a", [900.0] * 3, harness="another"),
    ]
    page = speed_table.document(speed_table.build(config, write(tmp_path / "s.jsonl", samples)))
    assert "117,000 (one sample)" in page["ranked"]
    assert "| 900 | 400 |" in page["ranked"]
    # The one the harness was mended for is marked, and its count with it.
    assert "| 3* |" in page["rows"]


def test_the_committed_page_is_what_the_samples_give() -> None:
    """Byte for byte, from the committed samples alone; a stale page is named on stderr."""
    assert speed_table.main(["--check"]) == 0


def test_the_baseline_is_read_from_its_own_folder_alone(monkeypatch: pytest.MonkeyPatch) -> None:
    """A later commit changes the product, the harness and other cards' configs, and no figure."""
    opened: list[str] = []
    real = Path.read_text

    def read_text(self: Path, *args: Any, **kwargs: Any) -> str:
        if self.resolve().is_relative_to(REPO):
            opened.append(self.resolve().relative_to(REPO).as_posix())
        return real(self, *args, **kwargs)

    monkeypatch.setattr(Path, "read_text", read_text)
    assert speed_table.main(["--check"]) == 0
    assert {p for p in opened if not p.startswith("packages/perf/baseline/")} == {"docs/speed.md"}


def test_a_run_adopted_says_nothing_of_whose_machine_it_was(tmp_path: Path) -> None:
    seen = cell("tui/a", [1.0], note="log C:\\Users\\dana\\AppData\\x.db")
    run = write(tmp_path / "run.jsonl", [seen])
    target = tmp_path / "samples.jsonl"
    speed_table.adopt({"samples": str(target)}, run)
    [kept] = speed_table.read_samples(target)[1]
    assert kept["note"] == "log C:\\Users\\someone\\AppData\\x.db"


def test_the_table_goes_where_it_is_told(tmp_path: Path) -> None:
    config = load_config(CONFIG)
    page = tmp_path / "speed.md"
    page.write_text((REPO / config["document"]).read_text(encoding="utf-8"), encoding="utf-8")
    own = tmp_path / "config.json"
    own.write_text(json.dumps({**config, "document": str(page)}), encoding="utf-8")
    out = tmp_path / "gv-speed.json"
    assert speed_table.main(["--config", str(own), "--out", str(out)]) == 0
    digest = hashlib.sha256(out.read_bytes()).hexdigest()
    # The committed page names the table it was written with: the same bytes, wherever it is put.
    assert digest in (REPO / config["document"]).read_text(encoding="utf-8")
