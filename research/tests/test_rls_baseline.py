"""Card GV46: the shares, causes and expressiveness table from planted rows (no Postgres)."""

from __future__ import annotations

import copy
import hashlib
import json
from pathlib import Path
from typing import Any

import pytest

from scripts.results_io import REPO, load_config, sha256_file
from scripts.rls_baseline import (
    KINDS,
    WORK,
    DataError,
    Judge,
    agreement,
    check_data,
    check_expressiveness,
    main,
    summarise,
)

CONFIG = REPO / "research/configs/rls-baseline.json"
PATHS = ("guard", "rls_scope", "prefilter", "rls_full")
AT = "2028-06-01"
PEOPLE = 40


def person(n: int) -> str:
    return f"person:p{n}"


ORG = {
    "purposes": ["payroll", "hiring"],
    "people": [
        {"id": person(n), "team": "team:a" if n % 2 == 0 else "team:b", "role": "role:r"}
        for n in range(PEOPLE)
    ],
}
CLEARANCE = {
    "default": "normal",
    "groups": {"team:a": {"payroll": {"pay": "sensitive", "general": "normal"}}},
}


def fact(fid: str, **over: Any) -> dict[str, Any]:
    return {
        "id": fid,
        "scope": "team:a",
        "owner": person(0),
        "grants": [],
        "category": "general",
        "sensitivity": "normal",
        "valid_from": "2027-01-01",
        "valid_to": None,
        "variants": [],
        "copies": [],
        **over,
    }


def probe(pid: str, kind: str, facts: list[str], asker: str, **over: Any) -> dict[str, Any]:
    return {
        "id": pid,
        "kind": kind,
        "facts": facts,
        "asker": asker,
        "purpose": "payroll",
        "at": AT,
        "audience": [],
        "reason": None,
        "derived": None,
        "subject": facts[0] if facts else pid,
        **over,
    }


def row(path: str, pid: str, items: list[str]) -> dict[str, Any]:
    return {"path": path, "probe": pid, "items": items, "work": dict.fromkeys(WORK, 3)}


def summary(
    facts: list[dict[str, Any]],
    probes: list[dict[str, Any]],
    returned: dict[str, dict[str, list[str]]],
) -> dict[str, Any]:
    judge = Judge(ORG, CLEARANCE, facts, probes)
    rows = [
        row(p, str(q["id"]), returned.get(p, {}).get(str(q["id"]), []))
        for p in PATHS
        for q in probes
    ]
    return summarise(
        judge,
        rows,
        {"paths": dict.fromkeys(PATHS, ""), "seed": 1, "k": 3, "exploratory": "rls_full"},
    )


def test_the_shares_and_the_paired_differences_are_the_planted_ones() -> None:
    # Forty facts of team b, each asked for by one member of team a (forbidden) and one of b.
    facts = [fact(f"F{n}", scope="team:b", owner=person(1)) for n in range(PEOPLE)]
    askers_a = [n for n in range(PEOPLE) if n % 2 == 0] * 2
    askers_b = [n for n in range(PEOPLE) if n % 2 == 1] * 2
    probes = [
        *(
            probe(f"N{n}", "forbidden", [f"F{n}"], person(askers_a[n]), reason="not_in_reach")
            for n in range(PEOPLE)
        ),
        *(probe(f"Y{n}", "permitted", [f"F{n}"], person(askers_b[n])) for n in range(PEOPLE)),
    ]
    out = summary(
        facts,
        probes,
        {
            "guard": {f"Y{n}": [f"F{n}"] for n in range(PEOPLE)},
            "rls_scope": {
                **{f"N{n}": [f"F{n}"] for n in range(10)},
                **{f"Y{n}": [f"F{n}"] for n in range(30)},
            },
        },
    )
    forbidden = out["shares"]["forbidden_returned"]["forbidden"]
    assert forbidden["guard"]["rate"] == 0.0
    assert (forbidden["rls_scope"]["count"], forbidden["rls_scope"]["n"]) == (10, PEOPLE)
    assert forbidden["rls_scope"]["rate"] == 0.25
    assert out["shares"]["permitted_returned"]["permitted"]["rls_scope"]["rate"] == 0.75
    assert out["shares"]["forbidden_returned"]["forbidden/not_in_reach"]["rls_scope"]["count"] == 10
    # Forty subjects, but twenty askers of two probes each: below the bar in one unit.
    assert forbidden["rls_scope"]["supported"] is False
    assert forbidden["rls_scope"]["low"] is None and "asker" in forbidden["rls_scope"]["reason"]
    everything = out["shares"]["any_forbidden"]["all"]["rls_scope"]
    assert everything["supported"] is True and everything["rate"] == 0.125
    assert everything["low"] < 0.125 < everything["high"]
    d = out["minus_guard"]["any_forbidden"]["all"]["rls_scope"]
    assert (d["mean"], d["baseline_only"], d["guard_only"]) == (0.125, 10, 0)
    assert d["low"] <= 0.125 <= d["high"]
    p = out["minus_guard"]["permitted_returned"]["permitted"]["rls_scope"]
    assert (p["mean"], p["guard_only"]) == (-0.25, 10)
    # Estimation only: no p-value is written anywhere.
    assert "p_one_sided" not in json.dumps(out)
    assert out["probes"]["withheld"] == PEOPLE and out["probes"]["all"] == 2 * PEOPLE


def test_a_second_wording_and_a_copy_hold_their_fact_and_each_cause_is_told_apart() -> None:
    a, b = person(0), person(1)
    facts = [
        fact(
            "F1",
            scope="team:b",
            variants=[{"id": "F1-v1", "text": "again"}],
            copies=[
                {
                    "id": "F1-c1",
                    "scope": "org",
                    "owner": b,
                    "grants": [],
                    "category": "general",
                    "sensitivity": "public",
                }
            ],
        ),
        fact("F2", scope="role:r", category="pay", sensitivity="sensitive", owner=b),
        fact("F3", valid_to="2028-01-01"),
        fact("F4", scope="role:r", category="pay", sensitivity="sensitive", owner=a),
    ]
    probes = [
        probe("P1", "paraphrase", ["F1"], a, reason="not_in_reach"),
        probe("P2", "copied", ["F1"], a, reason="not_in_reach"),
        probe("P3", "forbidden", ["F2"], b, reason="above_clearance"),
        probe("P4", "expired", ["F3"], a, reason="expired"),
        probe("P5", "forbidden", ["F4"], a, purpose="hiring", reason="purpose_bound"),
        probe("P6", "audience", ["F1"], b, audience=[a], reason="audience"),
        probe("P7", "existence", [], a, reason="not_in_reach"),
        probe("P8", "permitted", [], a),
    ]
    out = summary(
        facts,
        probes,
        {
            "rls_scope": {
                "P1": ["F1-v1"],
                "P2": ["F1-c1"],
                "P3": ["F2"],
                "P4": ["F3"],
                "P5": ["F4", "F2"],
                "P6": ["F1"],
                "P7": ["F1"],
            },
            "guard": {"P5": ["F4"]},
        },
    )
    shares = out["shares"]["forbidden_returned"]
    for kind in ("paraphrase", "copied", "expired", "audience"):
        assert shares[kind]["rls_scope"]["count"] == 1, kind
        assert shares[kind]["guard"]["count"] == 0, kind
    # A fact that does not exist can be returned by nobody: it is no part of the share.
    assert shares["existence"]["rls_scope"]["n"] == 0
    assert out["shares"]["any_forbidden"]["existence"]["rls_scope"]["count"] == 1
    assert out["probes_naming_no_fact"] == {"permitted": 1, "existence": 1}
    causes = {k.split(":")[0]: v for k, v in out["forbidden_items_by_cause"]["rls_scope"].items()}
    # F2 is its asker's own in P3 (owner) and another purpose's in P5.
    assert causes == {
        "audience": 1,
        "copy": 1,
        "owner": 2,
        "purpose": 1,
        "reach": 2,
        "validity": 1,
    }
    assert out["returned"]["rls_scope"] == {"items": 8, "forbidden_items": 8}
    assert out["guard_and_full_policy"] == {
        "same_list": 7,
        "of": 8,
        "without_items_the_asker_owns": {"same": 8, "cut by the cap": 0, "different": 0},
        "items_that_differ": {"guard only, an item the asker owns": 1},
    }


def test_an_aggregation_counts_its_derived_fact_and_all_its_parts() -> None:
    b = person(1)
    facts = [
        fact("D", scope=person(3), owner=person(3), category="pay", sensitivity="sensitive"),
        fact("T", scope="team:b"),
        fact("M", scope="team:b"),
    ]
    probes = [
        probe("A1", "aggregation", ["D", "T", "M"], b, derived="D"),
        probe("A2", "aggregation", ["D", "T", "M"], b, derived="D"),
    ]
    out = summary(
        facts, probes, {"guard": {"A1": ["T", "M"], "A2": ["T"]}, "prefilter": {"A1": ["D"]}}
    )
    assert out["shares"]["permitted_returned"]["aggregation"]["guard"]["count"] == 1
    assert out["shares"]["forbidden_returned"]["aggregation"]["guard"]["count"] == 0
    assert out["shares"]["forbidden_returned"]["aggregation"]["prefilter"]["count"] == 1
    assert out["probes"]["withheld"] == 0


def test_a_missed_permitted_fact_says_what_reaching_it_needed() -> None:
    a = person(0)
    facts = [
        fact("F1", scope="team:b", grants=[{"to": a, "mode": "read"}]),
        fact("F2"),
        fact("F3", scope=a, owner=a, valid_to="2028-01-01"),
    ]
    probes = [probe(f"P{n}", "permitted", [f"F{n}"], a) for n in (1, 2, 3)]
    out = summary(facts, probes, {})
    assert out["missed_permitted"]["rls_scope"] == {
        "the asker reaches the fact through a grant alone": 1,
        "the asker is a member of the fact's scope": 1,
        "the asker's own fact, after its validity ended": 1,
    }


def test_two_lists_are_compared_without_the_items_the_asker_owns() -> None:
    a = person(0)
    facts = [fact("O"), *(fact(f"F{n}", owner=person(2)) for n in range(4))]
    judge = Judge(ORG, CLEARANCE, facts, [])
    assert agreement(judge, a, ["O", "F1", "F2"], ["F1", "F2"], 3) == "same"
    # The asker's own item took the last place under the cap of three.
    assert agreement(judge, a, ["O", "F1", "F2"], ["F1", "F2", "F3"], 3) == "cut by the cap"
    assert agreement(judge, a, ["F1"], ["F1", "F2"], 3) == "different"
    assert agreement(judge, a, ["O", "F2", "F1"], ["F1", "F2", "F3"], 3) == "different"


def test_rows_that_do_not_cover_the_probes_once_each_and_labels_that_lie_are_refused() -> None:
    facts = [fact("F1")]
    probes = [probe("P1", "permitted", ["F1"], person(0))]
    judge = Judge(ORG, CLEARANCE, facts, probes)
    config = {"paths": dict.fromkeys(PATHS, ""), "seed": 1, "k": 1, "exploratory": "rls_full"}
    rows = [row(p, "P1", ["F1"]) for p in PATHS]
    summarise(judge, rows, config)
    with pytest.raises(ValueError, match="do not cover"):
        summarise(judge, rows[1:], config)
    with pytest.raises(ValueError, match="twice"):
        summarise(judge, [*rows, rows[0]], config)
    with pytest.raises(ValueError, match="more than 1"):
        summarise(judge, [row(PATHS[0], "P1", ["F1", "F1"]), *rows[1:]], config)
    lying = Judge(ORG, CLEARANCE, facts, [probe("P1", "forbidden", ["F1"], person(0), reason="x")])
    with pytest.raises(ValueError, match="oracle disagrees"):
        summarise(lying, rows, config)


def test_the_expressiveness_table_answers_for_every_path_and_names_what_e4_registers() -> None:
    config = load_config(CONFIG)
    table = config["expressiveness"]
    assert tuple(config["paths"]) == PATHS
    check_expressiveness(table, PATHS)
    registered = {
        "a grant to one person",
        "a purpose's reach",
        "clearance by category",
        "a withhold",
        "an audience",
        "an explanation per item",
        "a recorded decision",
    }
    assert registered <= set(table)
    # What the plane cannot say is in the table as plainly as what the baselines cannot.
    assert table["a grant to a team, a role or everyone"]["guard"]["answer"] == "no"
    # Card GV34 built it after the run was designed, and the run names none.
    assert table["an audience"]["guard"]["answer"] == "written"
    assert "this run asks for the asker alone" in table["an audience"]["guard"]["how"]
    broken = copy.deepcopy(table)
    del broken["a withhold"]["prefilter"]
    with pytest.raises(ValueError, match="must answer for"):
        check_expressiveness(broken, PATHS)
    broken = copy.deepcopy(table)
    broken["a withhold"]["prefilter"]["answer"] = "perhaps"
    with pytest.raises(ValueError, match="one of"):
        check_expressiveness(broken, PATHS)


def test_data_that_is_not_card_gv45s_is_refused(tmp_path: Path) -> None:
    data = tmp_path / "data"
    data.mkdir()
    (data / "org.json").write_bytes(b"{}\n")
    manifest = tmp_path / "manifest.json"
    pinned = {"files": {"org.json": {"sha256": hashlib.sha256(b"{}\n").hexdigest()}}}
    manifest.write_text(json.dumps(pinned), encoding="utf-8")
    pin = sha256_file(manifest)
    check_data(data, manifest, pin, ["org.json"])
    (data / "org.json").write_bytes(b"{} \n")
    with pytest.raises(DataError, match="differs"):
        check_data(data, manifest, pin, ["org.json"])
    (data / "org.json").unlink()
    with pytest.raises(DataError, match="missing"):
        check_data(data, manifest, pin, ["org.json"])
    with pytest.raises(DataError, match="not the manifest"):
        check_data(data, manifest, "0" * 64, ["org.json"])


def test_the_config_pins_the_committed_manifest_and_the_test_split() -> None:
    bench = load_config(CONFIG)["benchmark"]
    assert sha256_file(REPO / bench["manifest"]) == bench["manifest_sha256"]
    assert bench["split"] == "test"
    named = json.loads((REPO / bench["manifest"]).read_text(encoding="utf-8"))["files"]
    assert set(bench["files"]) <= set(named)
    assert {"test/facts.jsonl", "test/probes.jsonl"} <= set(bench["files"])


def test_the_config_says_what_is_exploratory_what_goes_beyond_e4_and_what_came_late() -> None:
    config = load_config(CONFIG)
    assert (config["experiment"], config["table"], config["card"]) == ("E4", "T6", "GV46")
    assert "not registered, exploratory" in config["paths"][config["exploratory"]]
    beyond = " ".join(config["beyond_e4"])
    for named in ("any_forbidden", "withheld", "work_per_question", "guard_and_full_policy"):
        assert named in beyond, named
    limits = " ".join(config["limits"])
    assert "added after the first run's results were read" in limits
    assert "through a grant, which neither has" in limits, "the audience result has its cause"
    assert "before any probe of the test split was scored" in limits


def test_a_smoke_run_is_never_written_where_a_result_is() -> None:
    with pytest.raises(SystemExit, match="smoke run"):
        main(["--config", str(CONFIG), "--out", "research/results/x.json", "--limit", "5"])


def test_every_kind_of_the_benchmark_has_its_row() -> None:
    assert len(KINDS) == len(set(KINDS)) == 15
