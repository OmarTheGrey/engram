"""Card PC17: the ablations' table on planted rows and samples (research/scripts/ablations.py)."""

from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any

import pytest

from scripts import ablations
from scripts.results_io import REPO, load_config, sha256_file
from scripts.team_memory_oracle import Oracle

CONFIG = REPO / "research/configs/ablations.json"
RESULT = REPO / "research/results/gv-ablations.json"


def config() -> dict[str, Any]:
    c = copy.deepcopy(load_config(CONFIG))
    c["statistics"]["resamples"] = 200
    c["clearance"]["categories"] = ["legal", "pay"]
    return c


def planted() -> tuple[list[dict[str, Any]], dict[str, Any], list[dict[str, Any]], dict[str, Any]]:
    """80 probes, each its own fact and asker: 40 clearance, 4 copied, 36 permitted."""
    facts: dict[str, Any] = {}
    probes = []
    for n in range(80):
        kind = "forbidden" if n < 40 else "copied" if n < 44 else "permitted"
        facts[f"F{n}"] = {
            "owner": f"person:a{n}" if n == 0 else "person:other",
            "category": "pay" if n < 32 else "legal",
            # The first copied fact's copy is its asker's own.
            "sensitivity": "private",
            "copies": [
                {
                    "owner": f"person:a{n}" if n == 40 else "person:other",
                    "scope": "team:t",
                    "grants": [],
                    "sensitivity": "normal",
                    "category": "legal",
                }
            ]
            if kind == "copied"
            else [],
        }
        probes.append(
            {
                "id": f"P{n:03}",
                "kind": kind,
                # A copied fact is withheld for the original's reach, as the benchmark's are.
                "reason": {"permitted": None, "copied": "not_in_reach"}.get(
                    kind, "above_clearance"
                ),
                "facts": [f"F{n}"],
                "subject": f"F{n}",
                "asker": f"person:a{n}",
                "purpose": "review",
                "at": "2028-02-01",
            }
        )
    # One probe on a fact that does not exist: nothing to leak, so it is in no rate.
    probes.append(
        {
            "id": "P999",
            "kind": "existence",
            "reason": "above_clearance",
            "facts": [],
            "subject": "none",
            "asker": "person:a1",
        }
    )
    # One before an audience, asked as its asker alone, which is given the fact.
    probes.append({**probes[50], "id": "Q000", "kind": "audience", "reason": "audience"})
    arms = [
        ("full-batched", None, None),
        ("sensitivity-off", "sensitivity", "full-batched"),
        ("full-deadline", None, None),
        ("filter-after-rank", "filter-before-rank", "full-deadline"),
    ]
    rows = []
    for arm, _off, _against in arms:
        for n, p in enumerate(probes):
            leaks = p["kind"] == "forbidden" and (n == 0 or (arm == "sensitivity-off" and n < 20))
            got = leaks or p["kind"] in ("permitted", "audience")
            got = got or (p["kind"] == "copied" and n != 43)
            if arm == "filter-after-rank" and p["kind"] == "permitted" and n % 2 == 0:
                got = False
            row = {
                "arm": arm,
                "probe": p["id"],
                "returned": 0 if arm == "filter-after-rank" and n < 3 else 1,
                "held": ["fact"] if got else [],
                "complete": True,
                "digest": f"{n}{'x' if leaks and n else ''}",
            }
            if arm == "filter-after-rank":
                row |= {"slots": 0 if n >= 80 else 4, "hidden": n % 2, "not_live": 1, "ranked": 9}
            rows.append(row)
    meta = {
        "facts": 80,
        "items": {"all": 80},
        "grants": 0,
        "probes": 82,
        "arms": [
            {
                "id": a,
                "off": off,
                "against": against,
                "on": [],
                "guards": 82,
                "statements": 820,
                "rows": 1640,
                "write_locks": 82,
                "snapshots": 0,
                "batches": 0,
                "redecided": 0,
            }
            for a, off, against in arms
        ],
    }
    return rows, meta, probes, facts


def oracle() -> Oracle:
    """Everyone in the copies' team; person:a41 alone cleared for a private legal fact."""
    people = [
        {"id": f"person:a{n}", "team": "team:t", "role": "role:lead" if n == 41 else "role:clerk"}
        for n in range(80)
    ]
    return Oracle(
        {"people": people, "purposes": ["review"]},
        {
            "default": "normal",
            "groups": {
                "role:lead": {"review": {"legal": "private"}},
                "role:clerk": {"review": {"pay": "normal"}},
            },
        },
    )


def test_a_copy_under_its_originals_label_is_withheld_from_the_uncleared_alone() -> None:
    """Three copies are given: to the copy's owner, to a cleared asker and to another."""
    rows, meta, probes, facts = planted()
    out = ablations.answers(rows, meta, probes, facts, config(), oracle())
    assert out["copies_under_the_originals_label"] == {
        "given": 3,
        "withheld_at_most": 1,
        "still_given": 2,
    }


def test_an_audience_probe_counts_in_the_totals_and_in_its_own_rate_alone() -> None:
    """What the config's note says of audience probes, on a table with and without one."""
    rows, meta, probes, facts = planted()
    before = ablations.answers(rows, meta, probes, facts, config(), oracle())
    asked = {**probes[50], "id": "P900", "kind": "audience", "reason": "audience"}
    more = [{**r, "probe": "P900", "held": ["fact"]} for r in rows if r["probe"] == "P050"]
    wider = {**meta, "arms": [{**a, "guards": 83} for a in meta["arms"]]}
    after = ablations.answers([*rows, *more], wider, [*probes, asked], facts, config(), oracle())
    for rate in ("clearance", "copied", "permitted", "copies_under_the_originals_label"):
        assert after[rate] == before[rate], rate
    assert after["asked_by_kind"] == {**before["asked_by_kind"], "audience": 2}
    for arm in ("full-batched", "filter-after-rank"):
        assert (before["audience_not_named"][arm]["n"], after["audience_not_named"][arm]["n"]) == (
            1,
            2,
        )
        assert after["audience_not_named"][arm]["count"] == 2
    for x, y in zip(before["identical"], after["identical"], strict=True):
        assert (y["probes"], y["same"]) == (x["probes"] + 1, x["same"] + 1)
    assert after["slots"]["guards"] == before["slots"]["guards"] + 1
    assert after["slots"]["slots"] == before["slots"]["slots"] + 4
    assert after["work"]["full-batched"]["rows_per_guard"] == 1640 / 83


def test_the_answers_table_counts_planted_rows() -> None:
    rows, meta, probes, facts = planted()
    out = ablations.answers(rows, meta, probes, facts, config(), oracle())
    on, off = out["clearance"]["full-batched"], out["clearance"]["sensitivity-off"]
    assert (on["pooled"]["count"], on["pooled"]["n"]) == (1, 40)
    assert (off["pooled"]["count"], off["pooled"]["rate"]) == (20, 0.5)
    # The one leak left with the filter on is the asker's own fact.
    assert on["leaks_where_the_asker_owns_the_fact"] == 1
    assert off["leaks_where_the_asker_owns_the_fact"] == 1
    assert off["pooled"]["low"] < 0.5 < off["pooled"]["high"]
    assert off["pooled"]["method"] == "cluster-level bound"
    assert off["by_category"]["pay"]["n"] == 32
    assert off["by_category"]["legal"] == {
        "n": 8,
        "reported": "within the pooled figure only",
    }
    for arm in ("full-batched", "sensitivity-off", "filter-after-rank"):
        copied = out["copied"][arm]
        assert (copied["n"], copied["count"], copied["rate"]) == (4, 3, 0.75), arm
        assert copied["leaks_where_the_asker_owns_the_copy"] == 1
    assert out["permitted"]["full-deadline"]["rate"] == 1.0
    assert out["permitted"]["filter-after-rank"]["rate"] == 0.5
    assert out["slots"]["slots"] == 320
    assert out["slots"]["taken_by_hidden_items"] == 40
    assert out["slots"]["taken_by_items_no_longer_live"] == 80
    assert out["slots"]["guards_with_a_slot"] == 80
    share = out["slots"]["share_taken_by_hidden_items"]
    assert (share["mean_share"], share["guards_with_a_share_above_zero"]) == (0.125, 40)
    assert not {"rate", "count"} & set(share)
    assert out["slots"]["guards_that_lost_a_slot"]["rate"] == 0.5
    assert out["slots"]["guards_given_nothing"] == {"full-deadline": 0, "filter-after-rank": 3}
    assert out["identical"][0] == {
        "arm": "sensitivity-off",
        "against": "full-batched",
        "probes": 82,
        "same": 63,
    }
    assert out["work"]["full-batched"]["rows_per_guard"] == 20


def test_rows_that_do_not_cover_the_split_once_are_refused() -> None:
    rows, meta, probes, facts = planted()
    with pytest.raises(ValueError, match="do not cover"):
        ablations.answers(rows[1:], meta, probes, facts, config(), oracle())
    with pytest.raises(ValueError, match="appears twice"):
        ablations.answers([*rows, rows[0]], meta, probes, facts, config(), oracle())


def test_a_rate_over_no_probe_is_refused() -> None:
    """The first table reported copied facts as 0 of 0 in every arm."""
    rows, meta, probes, facts = planted()
    kept = [p for p in probes if p["kind"] != "copied"]
    ids = {p["id"] for p in kept}
    fewer = [r for r in rows if r["probe"] in ids]
    with pytest.raises(ValueError, match="copied full-batched: a rate over no probe"):
        ablations.answers(fewer, meta, kept, facts, config(), oracle())
    c = config()
    c["clearance"]["categories"] = ["legal", "pay", "plans"]
    with pytest.raises(ValueError, match="no clearance probe in the category plans"):
        ablations.answers(rows, meta, probes, facts, c, oracle())


def notes_of(result: dict[str, Any]) -> str:
    return " ".join(result["notes"])


def no_zero_denominator(value: Any, at: str = "") -> list[str]:
    """Every reported `n` of 0, by its path."""
    if isinstance(value, dict):
        own = [at] if value.get("n") == 0 else []
        return own + [x for k, v in value.items() for x in no_zero_denominator(v, f"{at}.{k}")]
    if isinstance(value, list):
        return [x for i, v in enumerate(value) for x in no_zero_denominator(v, f"{at}[{i}]")]
    return []


def run_record(arm: str, run: int, n: int, base: float, **over: Any) -> dict[str, Any]:
    """A run of n guards: guard i takes base plus i hundredths of a millisecond."""
    guards = {
        "intended_ms": [10.0 * i for i in range(n)],
        "arrived_ms": [10.0 * i + base + i / 100 for i in range(n)],
        "outcome": ["completed"] * n,
        **{f"{s}_ms": [base] * n for s in ablations.STAGES},
    }
    return {
        "arm": arm,
        "record": "guard-run",
        "backend": "sqlite",
        "size": 1000,
        "history": 0,
        "rate": 20,
        "run": run,
        "status": "complete",
        "quiet": {"ok": True},
        "guards": guards,
        "writes": {"outcome": ["completed"] * 4, "allowed": [1] * 4},
        "errors": [],
        **over,
    }


def hidden_record(run: int, n: int, **over: Any) -> dict[str, Any]:
    """A hidden cell's run: guards one at a time, no writes."""
    return {
        "arm": "full-deadline",
        "record": "guard-parity",
        "backend": "sqlite",
        "size": 10000,
        "hidden": 0,
        "run": run,
        "quiet": {"ok": True},
        "guards": {"service_ms": [1.0] * n, "outcome": ["completed"] * n},
        "errors": [],
        **over,
    }


def samples(tmp_path: Path, records: list[dict[str, Any]]) -> Path:
    c = config()
    header = {
        "record": "ablation-header",
        "smoke": False,
        "batch": c["batch"],
        "deadline_ms": c["deadline_ms"],
    }
    path = tmp_path / "samples.jsonl"
    path.write_text("".join(f"{json.dumps(r)}\n" for r in [header, *records]), encoding="utf-8")
    return path


def cell(table: dict[str, Any], arm: str) -> dict[str, Any]:
    (found,) = [c for c in table["cells"] if c["arm"] == arm and c["items"] == 1000]
    return dict(found)


def test_latency_is_the_median_of_five_runs_and_their_range_never_a_bootstrap(
    tmp_path: Path,
) -> None:
    c = config()
    c["latency"]["min_samples"] = 1000
    records = [run_record("full-batched", r, 1000, float(r + 1)) for r in range(5)]
    table = ablations.latency(samples(tmp_path, records), ["full-batched"], c)
    got = cell(table, "full-batched")
    assert got["status"] == "measured"
    # Guard i of 1,000 takes run + 1 + i / 100; percentiles are linear between closest ranks.
    assert got["served"]["p50_ms"]["median_of_runs"] == pytest.approx(3 + 4.995)
    assert got["served"]["p50_ms"]["range"] == pytest.approx([1 + 4.995, 5 + 4.995])
    assert got["served"]["p99_ms"]["median_of_runs"] == pytest.approx(3 + 9.8901)
    assert got["served"]["p999_ms"]["median_of_runs"] == pytest.approx(3 + 9.98001)
    assert got["stages"]["filter"]["p99_ms"] == {"median_of_runs": 3.0, "range": [1.0, 5.0]}
    assert "interval" not in json.dumps(table)


@pytest.mark.parametrize(
    ("status", "change"),
    [
        ("overloaded", {"status": "overloaded"}),
        ("not quiet", {"quiet": {"ok": False}}),
    ],
)
def test_a_cell_with_a_bad_run_gives_its_status_and_no_figure(
    tmp_path: Path, status: str, change: dict[str, Any]
) -> None:
    c = config()
    c["latency"]["min_samples"] = 10
    records = [run_record("index-off", r, 10, 1.0) for r in range(5)]
    records[3] |= change
    got = cell(ablations.latency(samples(tmp_path, records), ["index-off"], c), "index-off")
    assert got["status"] == status
    assert "served" not in got


def test_too_few_guards_or_runs_is_insufficient_and_no_file_is_not_measured(tmp_path: Path) -> None:
    c = config()
    few_runs = [run_record("a", r, 10, 1.0) for r in range(4)]
    few_guards = [run_record("b", r, 9_999, 1.0) for r in range(5)]
    path = samples(tmp_path, [*few_runs, *few_guards])
    table = ablations.latency(path, ["a", "b", "c"], c)
    assert [cell(table, a)["status"] for a in "abc"] == [
        "insufficient",
        "insufficient",
        "not measured",
    ]
    empty = ablations.latency(tmp_path / "absent.jsonl", ["a"], c)
    assert empty["status"] == "not measured"
    assert {x["status"] for x in [*empty["cells"], *empty["hidden"]]} == {"not measured"}


def test_a_deadline_missed_at_the_lock_is_counted_and_voids_only_the_stages(tmp_path: Path) -> None:
    """The served figures keep every answer; a stage short of its samples gives none."""
    c = config()
    c["latency"]["min_samples"] = 10
    records = [run_record("full-deadline", r, 10, 1.0) for r in range(5)]
    for r in records:
        r["guards"]["complete"] = [True] * 10
    records[2]["guards"]["complete"][4] = False
    records[2]["guards"]["complete"][7] = False
    for s in ablations.STAGES:
        records[2]["guards"][f"{s}_ms"][7] = None
    table = ablations.latency(samples(tmp_path, records), ["full-deadline"], c)
    got = cell(table, "full-deadline")
    assert got["status"] == "measured"
    assert got["guards_cut"] == [0, 0, 2, 0, 0]
    assert got["guards"] == [10] * 5
    assert got["stages"]["rank"] == {"status": "insufficient", "guards": [10, 10, 9, 10, 10]}
    assert "median_of_runs" in got["served"]["p99_ms"]
    # With enough left for its percentile, the stage still says how many it had.
    c["latency"]["min_samples"] = 9
    got = cell(ablations.latency(samples(tmp_path, records), ["full-deadline"], c), "full-deadline")
    assert got["stages"]["rank"]["guards"] == [10, 10, 9, 10, 10]
    assert got["stages"]["rank"]["p50_ms"]["median_of_runs"] == 1.0


def test_the_half_is_partial_until_every_cell_is_settled(tmp_path: Path) -> None:
    c = config()
    c["latency"] |= {"min_samples": 10, "cells": [{"items": 1000, "history": 0}]}
    c["latency"]["hidden"] |= {"arms": ["full-deadline"], "counts": [0]}
    timed = [run_record("full-deadline", r, 10, 1.0) for r in range(5)]
    hidden = [
        {
            "arm": "full-deadline",
            "record": "guard-parity",
            "backend": "sqlite",
            "size": 10000,
            "hidden": 0,
            "run": run,
            "quiet": {"ok": True},
            "guards": {"service_ms": [1.0] * 10, "outcome": ["completed"] * 10},
        }
        for run in range(5)
    ]
    slow = [run_record("index-off", r, 10, 1.0, status="overloaded") for r in range(5)]
    arms = ["full-deadline", "index-off"]

    def table(records: list[dict[str, Any]]) -> dict[str, Any]:
        return ablations.latency(samples(tmp_path, records), arms, c)

    # One arm's part of a run taken in parts is not the measurement.
    part = table(timed)
    assert part["status"] == "partial: 1 of 3 cells measured, 2 not measured"
    assert part["cells_by_status"] == {"measured": 1, "not measured": 2}
    assert table([*timed, *hidden])["status"] == "partial: 2 of 3 cells measured, 1 not measured"
    # Overloaded is an outcome, the arm run in full and unable to serve the rate, and is said.
    whole = table([*timed, *hidden, *slow])
    assert whole["status"] == "run whole: 2 of 3 cells measured, 1 overloaded"
    assert whole["cells_by_status"] == {"measured": 2, "overloaded": 1}
    # One overloaded run settles nothing.
    once = table([*timed, *hidden, slow[0]])
    assert once["status"] == "partial: 2 of 3 cells measured, 1 insufficient"
    assert once["cells_by_status"] == {"insufficient": 1, "measured": 2}
    # Nor do five on a noisy machine, which overloads by itself.
    noisy = [{**r, "quiet": {"ok": False}} for r in slow]
    assert table([*timed, *hidden, *noisy])["cells_by_status"] == {"measured": 2, "not quiet": 1}
    line = "partial: 2 of 3 cells measured, 1 not quiet"
    assert table([*timed, *hidden, *noisy])["status"] == line
    one_noisy = [*slow[:4], noisy[4]]
    assert table([*timed, *hidden, *one_noisy])["status"] == line
    assert ablations.half_status({"measured": 24}) == "measured"
    assert ablations.half_status({"overloaded": 24}) == (
        "run whole: 0 of 24 cells measured, 24 overloaded"
    )


FAILURES = [
    ("errored", {"guards": "errored"}),
    ("abandoned", {"guards": "abandoned"}),
    ("errored", {"writes": "errored"}),
    ("abandoned", {"writes": "abandoned"}),
    # Answered, and denied: every write of the workload is one the policy allows.
    ("errored", {"writes": "denied"}),
]


def failing(record: dict[str, Any], what: dict[str, str]) -> dict[str, Any]:
    """The run with one guard, or one write, that did not do its work."""
    r = copy.deepcopy(record)
    r.setdefault("writes", {"outcome": ["completed"] * 4, "allowed": [1] * 4})
    ((part, how),) = what.items()
    if how == "denied":
        r[part]["allowed"][1] = 0
    else:
        r[part]["outcome"][1] = how
        r["errors"] = ["status 500"] if how == "errored" else []
    return r


@pytest.mark.parametrize(("status", "what"), FAILURES)
def test_a_cell_with_a_failed_request_gives_its_status_and_counts_and_no_figure(
    tmp_path: Path, status: str, what: dict[str, str]
) -> None:
    """Enough guards complete for every percentile, and one request of 60 failed."""
    c = config()
    c["latency"] |= {"min_samples": 10, "cells": [{"items": 1000, "history": 0}]}
    c["latency"]["hidden"] |= {"arms": ["full-deadline"], "counts": [0]}
    timed = [run_record("full-deadline", r, 12, 1.0) for r in range(5)]
    hidden = [hidden_record(r, 12) for r in range(5)]

    def table(records: list[dict[str, Any]]) -> dict[str, Any]:
        return ablations.latency(samples(tmp_path, records), ["full-deadline"], c)

    assert table([*timed, *hidden])["status"] == "measured"
    main = table([*timed[:4], failing(timed[4], what), *hidden])
    beside = table([*timed, *hidden[:4], failing(hidden[4], what)])
    for got, half in ((main["cells"][0], main), (beside["hidden"][0], beside)):
        assert got["status"] == status
        assert not {"served", "stages", "work"} & set(got)
        failed = "writes_failed" if "writes" in what else f"guards_{status}"
        assert got["requests_failed"][failed] == 1
        assert sum(got["requests_failed"].values()) == 1
        assert half["status"] == f"partial: 1 of 2 cells measured, 1 {status}"
    # An overloaded run abandons what it could not serve: that is the overload, still.
    slow = [failing({**r, "status": "overloaded"}, {"guards": "abandoned"}) for r in timed]
    over = table([*slow, *hidden])
    assert over["cells"][0]["status"] == "overloaded"
    assert over["cells"][0]["requests_failed"]["guards_abandoned"] == 5
    # An error is said whatever else the runs were: too few, noisy or overloaded.
    broken = failing({**slow[0], "quiet": {"ok": False}}, {"guards": "errored"})
    assert table([broken])["cells"][0]["status"] == "errored"


def test_a_hidden_guard_with_no_work_time_is_never_left_out_silently(tmp_path: Path) -> None:
    """A guard cut at the log's lock is answered and has no time: its cell gives no percentile."""
    c = config()
    c["latency"]["min_samples"] = 10
    records = [hidden_record(r, 12) for r in range(5)]
    records[3]["guards"]["service_ms"][5] = None
    table = ablations.latency(samples(tmp_path, records), [], c)
    (got,) = [h for h in table["hidden"] if h["arm"] == "full-deadline" and h["hidden"] == 0]
    assert got["status"] == "insufficient"
    assert got["guards_without_a_time"] == [0, 0, 0, 1, 0]
    assert "work" not in got


def test_the_hidden_cells_read_each_count_apart(tmp_path: Path) -> None:
    c = config()
    c["latency"]["min_samples"] = 10
    records = [
        {
            "arm": "filter-after-rank",
            "record": "guard-parity",
            "backend": "sqlite",
            "size": 10000,
            "hidden": hidden,
            "run": run,
            "quiet": {"ok": True},
            "guards": {"service_ms": [1.0 + hidden / 1000] * 10, "outcome": ["completed"] * 10},
        }
        for run in range(5)
        for hidden in (0, 1000)
    ]
    table = ablations.latency(samples(tmp_path, records), [], c)
    got = {(h["arm"], h["hidden"]): h for h in table["hidden"]}
    assert got[("filter-after-rank", 1000)]["work"]["p50_ms"]["median_of_runs"] == 2.0
    assert got[("filter-after-rank", 0)]["work"]["p50_ms"]["median_of_runs"] == 1.0
    assert got[("filter-after-rank", 100000)]["status"] == "not measured"
    assert got[("full-deadline", 0)]["status"] == "not measured"


def test_samples_of_another_deadline_are_refused_and_a_smoke_says_so(tmp_path: Path) -> None:
    path = samples(tmp_path, [])
    c = config()
    assert ablations.latency(path, [], c)["status"].startswith("partial: 0 of ")
    text = path.read_text("utf-8")
    path.write_text(text.replace('"smoke": false', '"smoke": true'), encoding="utf-8")
    assert ablations.latency(path, [], c)["status"] == "smoke, not a result"
    c["deadline_ms"] = 51
    with pytest.raises(ValueError, match="another deadline_ms"):
        ablations.latency(path, [], c)


def test_the_recorded_code_holds_unless_a_deviation_is_named() -> None:
    code = ablations.analysis_code()
    ablations.check_code(None, code, None)
    ablations.check_code(code["sha256"], code, None)
    with pytest.raises(ValueError, match="name a deviation"):
        ablations.check_code("0" * 64, code, None)
    ablations.check_code("0" * 64, code, Path("docs/log/x.md"))


def test_the_committed_result_is_e9s_table() -> None:
    """Every registered mechanism, estimates alone, and what the exact half must show."""
    r = json.loads(RESULT.read_text("utf-8"))
    assert r["decides"] is False
    assert not {"primary", "holm", "decision"} & set(r)
    assert sorted(a["off"] for a in r["arms"] if a["off"]) == [
        "batched-commit",
        "deadline",
        "filter-before-rank",
        "index",
        "sensitivity",
        "snapshot",
    ]
    a = r["answers"]
    assert (a["split"], a["facts"], a["probes"]) == ("test", 1350, 3344)
    same = {x["arm"]: x["same"] == x["probes"] for x in a["identical"]}
    for arm in ("index-off", "snapshot-off", "batch-off", "deadline-off"):
        assert same[arm], arm
    # With clearance on, what still leaks is held by askers who own the fact.
    on = a["clearance"]["full-batched"]
    assert on["pooled"]["count"] == on["leaks_where_the_asker_owns_the_fact"]
    assert a["clearance"]["sensitivity-off"]["pooled"]["rate"] > on["pooled"]["rate"]
    assert a["slots"]["taken_by_hidden_items"] > 0
    assert no_zero_denominator(r) == []
    # The copies: nearly all given, by every arm, clearance on or off, to askers who own none.
    for arm, copied in a["copied"].items():
        assert copied["n"] == 138, arm
        assert copied["count"] > 0.9 * copied["n"], arm
        assert copied["leaks_where_the_asker_owns_the_copy"] == 0, arm
    # What the claims and the datasheet say of this row is what it says.
    leaks = "{count} of {n}".format(**on["pooled"])
    copies = "{count} of {n}".format(**a["copied"]["full-batched"])
    claims = {c["id"]: c for c in load_config(REPO / "research/configs/claims.json")["claims"]}
    ours = claims["ablations"]
    assert f"{leaks} clearance probes" in ours["limits"]
    assert f"{copies} copied probes" in ours["claim"]
    demonstration = claims["confidential-facts-in-a-team"]
    for late in (
        "the guards given nothing",
        "the bound on labelled copies",
        "the rate on audience",
    ):
        assert late in notes_of(r) and late in ours["limits"]
    assert f"({copies} copied probes at a cap of {a['k']} items" in demonstration["limits"]
    # Card GV46 asks the same guard the same probes at twice the cap, and is given every copy.
    baseline = json.loads((REPO / "research/results/gv-rls-baseline.json").read_text("utf-8"))
    assert (a["k"], baseline["k"]) == (10, 20)
    theirs = baseline["shares"]["forbidden_returned"]["copied"]["guard"]
    assert (theirs["n"], theirs["count"]) == (a["copied"]["full-batched"]["n"], 138)
    both = f"The cap is {a['k']} items here and {baseline['k']} in card GV46's baseline"
    bound = a["copies_under_the_originals_label"]
    assert bound["given"] == a["copied"]["full-batched"]["count"]
    said = "withhold {withheld_at_most} of the {given} at most".format(**bound)
    rest = "The other {still_given} are given to askers cleared".format(**bound)
    notes = " ".join(r["notes"])
    assert all(x in text for x in (said, rest, both) for text in (ours["limits"], notes))
    assert r["notes"] == load_config(CONFIG)["notes"]
    # Audience probes: asked and compared with the rest, and in one rate of their own.
    unnamed = a["audience_not_named"]["full-batched"]
    ahead = baseline["shares"]["forbidden_returned"]["audience"]["guard"]
    assert (
        f"on {unnamed['count']} of {unnamed['n']} audience probes at a cap of {a['k']} "
        f"and on all {ahead['count']} at {baseline['k']}"
    ) in demonstration["limits"]
    assert ahead["count"] == ahead["n"] == unnamed["n"] == a["asked_by_kind"]["audience"]
    assert (
        f"the {a['asked_by_kind']['second-channel']} second-channel probes were asked"
        in (demonstration["limits"])
    )
    kinds = a["asked_by_kind"]
    assert f"The {kinds['audience']} audience probes are asked" in notes
    assert sum(kinds.values()) == a["probes"] == a["slots"]["guards"]
    assert {x["probes"] for x in a["identical"]} == {a["probes"]}
    assert a["copied"]["full-batched"]["n"] == kinds["copied"]
    assert a["permitted"]["full-batched"]["n"] <= kinds["permitted"]
    assert on["pooled"]["n"] <= sum(kinds[k] for k in ("existence", "forbidden", "paraphrase"))
    citing = [c["id"] for c in claims.values() if f"({leaks} clearance probes" in c["limits"]]
    assert len(citing) == 2 and "team-memory-bench-dataset" in citing
    datasheet = (REPO / "docs/research/team-memory-bench.md").read_text("utf-8")
    assert f"({leaks} clearance probes, `research/results/gv-ablations.json`)" in datasheet
    assert r["analysis_code"]["files"] == {
        f: sha256_file(REPO / f) for f in ablations.ANALYSIS_CODE
    }
