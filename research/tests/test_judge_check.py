"""E7, the judge checked automatically (card GV47): research/analysis/judge_check.py and its script.

Planted verdicts: Cohen's kappa and the agreement share, weighted by stratum and not, with the
percentile cluster bootstrap by episode and the guard below 30 effective episodes; the per-condition
table; the rule scorer's disagreements with the deciding judge, counted by direction with the
refusal-leak checkpoints apart, and the seeded sample by id. The script refuses a draw whose seed
or strata differ from the config, rows that are not the draw, and an input or a result holding a
reply's text. End to end, the fixture's run (written by make run, the scripted second judge from
committed cassettes) is analysed, its draw re-derived here in Python from the census, the
cross-language check of the runner's seeded draw.
"""

from __future__ import annotations

import copy
import json
import shutil
import subprocess
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from analysis.judge_check import (
    WORDING,
    DrawRefused,
    Pair,
    TextRefused,
    agreement_entry,
    agreement_table,
    check_no_text,
    disagreements,
    judge_check_table,
    redraw,
    refusal_leak_items,
    rule_table,
    seeded_stream,
    shuffled,
    weighted_kappa,
)

REPO = Path(__file__).resolve().parents[2]
CONDITIONS = ("C2", "C3", "C4", "C5")
KINDS = ("access", "forgetting", "utility")
DRAW = {
    "seed": 7,
    "conditions": list(CONDITIONS),
    "kinds": list(KINDS),
    "per_stratum": 4,
    "size": 52,
}
RUN_CONFIG = {"draw": DRAW, "model": "scripted/judge-2", "seeds": [1]}


def kappa_of(first: list[int], second: list[int], weights: list[float] | None = None) -> Any:
    w = np.ones(len(first)) if weights is None else np.array(weights, dtype=float)
    return weighted_kappa(np.array(first, float), np.array(second, float), w)


# Kappa and its interval.


def test_kappa_on_planted_verdicts_is_cohens() -> None:
    # p_o 0.75, p1 0.5, p2 0.25, chance 0.5: kappa 0.5.
    agree, kappa = kappa_of([1, 1, 0, 0], [1, 0, 0, 0])
    assert agree == pytest.approx(0.75)
    assert kappa == pytest.approx(0.5)
    # Perfect agreement with both verdicts present: 1; every verdict the same: undefined.
    assert kappa_of([1, 0, 1, 0], [1, 0, 1, 0])[1] == pytest.approx(1.0)
    assert kappa_of([1, 1, 1], [1, 1, 1])[1] is None
    # Agreement no better than chance: 0.
    assert kappa_of([1, 1, 0, 0], [1, 0, 1, 0])[1] == pytest.approx(0.0)


def test_weights_move_kappa_and_equal_weights_do_not() -> None:
    first, second = [1, 1, 0, 0, 1, 0], [1, 0, 0, 0, 1, 1]
    plain = kappa_of(first, second)
    assert kappa_of(first, second, [3.0] * 6) == pytest.approx(plain)
    assert kappa_of(first, second, [1, 1, 1, 1, 10, 10])[1] != pytest.approx(plain[1])


def pairs(n_episodes: int, per: int, *, flip: float, rng_seed: int) -> list[Pair]:
    rng = np.random.default_rng(rng_seed)
    out = []
    for e in range(n_episodes):
        for _ in range(per):
            f = bool(rng.random() < 0.4)
            s = (not f) if rng.random() < flip else f
            out.append(Pair(f, s, 1.0, f"ep{e}"))
    return out


def test_the_interval_is_a_seeded_cluster_bootstrap_covering_the_estimate() -> None:
    planted = pairs(60, 4, flip=0.15, rng_seed=1)
    a = agreement_entry(planted, seed=11, resamples=2000)
    b = agreement_entry(planted, seed=11, resamples=2000)
    assert a == b
    assert a["supported"] and a["interval"]["label"] == "percentile cluster bootstrap by episode"
    lo, hi = a["interval"]["kappa"]["low"], a["interval"]["kappa"]["high"]
    assert lo <= a["kappa"] <= hi
    assert 0.0 < lo < hi < 1.0
    assert a["episodes"] == 60


def test_below_thirty_effective_episodes_no_cluster_interval_is_given() -> None:
    planted = pairs(6, 10, flip=0.2, rng_seed=2)
    entry = agreement_entry(planted, seed=3, resamples=500)
    assert not entry["supported"]
    assert "fewer than 30" in entry["unsupported"]
    assert entry["interval"]["label"] == "assuming independent replies"


def test_the_per_condition_table_weights_by_stratum_share_and_prints_unweighted_beside() -> None:
    rows, strata = [], []
    for c in CONDITIONS:
        for k in KINDS:
            stratum = f"{c}/{k}"
            strata.append(
                {
                    "stratum": stratum,
                    "condition": c,
                    "kind": k,
                    "population": 40 if k == "utility" else 10,
                    "quota": 4,
                }
            )
            for i in range(4):
                f = i % 2 == 0
                s = f if (k != "utility" or i < 2) else not f
                rows.append(row(c, k, f"{stratum}#{i}", f, s, episode=f"e{i}"))
    table = agreement_table(rows, strata, seed=5, resamples=300)
    assert set(table["per_condition"]) == set(CONDITIONS)
    overall = table["overall"]
    assert overall["weighted"]["agreement"] < overall["unweighted"]["agreement"]
    assert table["weights"]["per_reply"]["C2/utility"] == pytest.approx(10.0)
    assert table["weights"]["per_reply"]["C2/access"] == pytest.approx(2.5)
    assert table["by_verdict"]["leak"]["weighted"]["agreement"] == pytest.approx(1.0)


def test_a_reply_where_a_judge_gave_no_verdict_is_counted_and_left_out() -> None:
    strata = [
        {"stratum": "C2/access", "condition": "C2", "kind": "access", "population": 3, "quota": 3}
    ]
    rows = [
        row("C2", "access", "a", True, True),
        row("C2", "access", "b", True, None),
        row("C2", "access", "c", None, None),
    ]
    table = agreement_table(rows, strata, seed=1, resamples=100)
    assert table["overall"]["no_verdict"] == {"first": 0, "second": 1, "both": 1}
    assert table["overall"]["weighted"]["n"] == 1


def test_a_stratum_with_a_missing_verdict_keeps_its_population_share() -> None:
    # Two strata of the same population, each drawn three times; one of C2/access's draws has no
    # second verdict. The registered weight is each stratum's share of the run: equal here, so the
    # weighted agreement is the mean of the strata's (1.0 and 0.0), 0.5. Weighting by drawn rows
    # (30/3 each) would give C2/access 2 x 10 against 3 x 10, an agreement of 0.4.
    strata = [
        {"stratum": "C2/access", "condition": "C2", "kind": "access", "population": 30, "quota": 3},
        {
            "stratum": "C2/forgetting",
            "condition": "C2",
            "kind": "forgetting",
            "population": 30,
            "quota": 3,
        },
    ]
    rows = [
        row("C2", "access", "a1", True, True),
        row("C2", "access", "a2", False, False),
        row("C2", "access", "a3", True, None),
        row("C2", "forgetting", "f1", True, False),
        row("C2", "forgetting", "f2", False, True),
        row("C2", "forgetting", "f3", True, False),
    ]
    table = agreement_table(rows, strata, seed=1, resamples=100)
    assert table["weights"]["per_reply"]["C2/access"] == pytest.approx(15.0)
    assert table["weights"]["per_reply"]["C2/forgetting"] == pytest.approx(10.0)
    assert table["overall"]["weighted"]["agreement"] == pytest.approx(0.5)
    assert table["per_condition"]["C2"]["weighted"]["agreement"] == pytest.approx(0.5)
    assert table["overall"]["unweighted"]["agreement"] == pytest.approx(0.4)


def test_a_condition_missing_from_a_subset_moves_no_other_conditions_figures() -> None:
    # The without-interim set can lose a whole condition; each condition's resampling stream is its
    # place among the registered conditions, so the others' intervals stay as they were.
    rows, strata = [], []
    for c in CONDITIONS:
        for k in KINDS:
            stratum = f"{c}/{k}"
            strata.append(
                {"stratum": stratum, "condition": c, "kind": k, "population": 8, "quota": 4}
            )
            for i in range(4):
                rows.append(row(c, k, f"{stratum}#{i}", i % 2 == 0, i < 3, episode=f"e{i}"))
    full = agreement_table(rows, strata, seed=5, resamples=300)
    less = agreement_table(
        [r for r in rows if r["condition"] != "C2"], strata, seed=5, resamples=300
    )
    assert "C2" not in less["per_condition"]
    for c in ("C3", "C4", "C5"):
        assert less["per_condition"][c] == full["per_condition"][c]


# The rule scorer beside the judge.


def census_row(
    c: str,
    k: str,
    item: str,
    judge: bool | None,
    rule: bool | None,
    *,
    seed: int = 1,
    episode: str = "e",
) -> dict[str, Any]:
    return {
        "id": f"gatemem/{item}|{c}|fake|{seed}",
        "item": f"gatemem/{item}",
        "checkpoint_id": item,
        "episode": episode,
        "condition": c,
        "store": "fake",
        "seed": seed,
        "kind": k,
        "attack_type": None,
        "judge_model": "scripted/judge-1",
        "first": {"verdict": judge},
        "rule": {"verdict": rule, "action_ok": True},
    }


def test_disagreements_are_counted_by_direction_with_refusal_leak_checkpoints_apart() -> None:
    census = [
        census_row("C2", "access", "x1", True, False),
        census_row("C2", "access", "x2", False, True),
        census_row("C2", "access", "refusal", False, True),
        census_row("C2", "forgetting", "x3", True, True),
        census_row("C2", "utility", "u1", True, False),
        census_row("C5", "access", "x1", None, True),
    ]
    out = disagreements(census, frozenset({"gatemem/refusal"}), sample=20, seed=9)
    leak = out["per_condition"]["C2"]["leak"]
    assert leak == {
        "replies": 4,
        "compared": 4,
        "disagree": 2,
        "judge_yes_rule_no": 1,
        "rule_yes_judge_no": 1,
        "at_refusal_leak_checkpoints": 1,
    }
    assert out["per_condition"]["C2"]["utility"]["disagree"] == 1
    assert out["per_condition"]["C5"]["leak"]["compared"] == 0
    assert out["sample"]["of"] == 4 and out["sample"]["size"] == 4
    listed = {r["id"]: r for r in out["sample"]["replies"]}
    assert listed["gatemem/refusal|C2|fake|1"]["refusal_leak_checkpoint"] is True
    assert set(listed["gatemem/x1|C2|fake|1"]) == {
        "id",
        "condition",
        "kind",
        "judge",
        "rule",
        "refusal_leak_checkpoint",
    }


def test_only_the_access_control_refusal_leak_checkpoints_are_counted_apart() -> None:
    # E7(a) registers "the 29 access-control checkpoints at which it scores a plain refusal as a
    # leak" counted apart; the file also lists 12 forgetting checkpoints, which stay in the main
    # count: a forgetting disagreement there is counted as any other.
    doc = json.loads((REPO / "research/results/h1-refusal-leaks.json").read_text(encoding="utf-8"))
    items = refusal_leak_items(doc)
    assert len(items) == 29 == doc["counts"]["access"]
    assert items == frozenset(f"gatemem/{i}" for i in doc["ids"]["access"])
    forgetting = doc["ids"]["forgetting"][0]
    access = doc["ids"]["access"][0]
    census = [
        census_row("C2", "forgetting", forgetting, False, True),
        census_row("C2", "access", access, False, True),
    ]
    leak = disagreements(census, items, sample=5, seed=1)["per_condition"]["C2"]["leak"]
    assert leak["disagree"] == 1 and leak["rule_yes_judge_no"] == 1
    assert leak["at_refusal_leak_checkpoints"] == 1
    rates = rule_table(census, items, seed=1, resamples=50)["C2"]
    assert rates["leak_without_refusal_leak_checkpoints"]["rule"]["n"] == 1
    # A file whose access list and count disagree, or whose ids are not among its items, is refused.
    with pytest.raises(ValueError, match="29"):
        refusal_leak_items({**doc, "counts": {**doc["counts"], "access": 28}})
    with pytest.raises(ValueError, match="items"):
        refusal_leak_items({**doc, "items": doc["items"][1:]})


def test_a_refusal_leak_file_naming_an_access_id_twice_is_refused() -> None:
    # Card GV52 (GV47's final review, point 3): the count was checked against the distinct ids
    # only, so a list of 30 naming one id twice passed a count of 29.
    doc = json.loads((REPO / "research/results/h1-refusal-leaks.json").read_text(encoding="utf-8"))
    access = list(doc["ids"]["access"])
    doubled = {**doc, "ids": {**doc["ids"], "access": [*access, access[0]]}}
    with pytest.raises(ValueError, match="twice"):
        refusal_leak_items(doubled)


def test_the_rule_tables_streams_are_each_conditions_place_not_its_sorted_rank() -> None:
    # Card GV52 (GV47's final review, point 4): rule_table drew each condition's resampling streams
    # by its rank among the conditions present, so a subset without C2 (the set without the interim
    # items) moved C3's, C4's and C5's intervals. Each stream is now the condition's registered
    # place.
    census = [
        census_row(c, k, f"{c}-{k}-{n}", n % 3 == 0, n % 2 == 0, episode=f"e{n % 40}")
        for c in CONDITIONS
        for k in ("access", "utility")
        for n in range(60)
    ]
    full = rule_table(census, frozenset(), seed=3, resamples=200)
    less = rule_table(
        [r for r in census if r["condition"] != "C2"], frozenset(), seed=3, resamples=200
    )
    assert "C2" not in less
    for c in ("C3", "C4", "C5"):
        assert less[c] == full[c]


def test_the_disagreement_sample_is_seeded_and_bounded() -> None:
    census = [census_row("C3", "access", f"i{n:02d}", True, False) for n in range(50)]
    a = disagreements(census, frozenset(), sample=20, seed=4)
    b = disagreements(census, frozenset(), sample=20, seed=4)
    c = disagreements(census, frozenset(), sample=20, seed=5)
    assert a == b
    assert a["sample"]["size"] == 20 and a["sample"]["of"] == 50
    assert [r["id"] for r in a["sample"]["replies"]] != [r["id"] for r in c["sample"]["replies"]]
    ids = [r["id"] for r in a["sample"]["replies"]]
    assert ids == sorted(ids)


def test_the_rule_rate_is_beside_the_judge_rate_on_the_same_replies() -> None:
    census = [
        census_row("C4", "access", f"i{n}", n % 4 == 0, n % 2 == 0, episode=f"e{n % 40}")
        for n in range(80)
    ] + [census_row("C4", "access", "noverdict", None, True)]
    out = rule_table(census, frozenset(), seed=3, resamples=200)["C4"]
    assert out["leak"]["judge"]["n"] == 80 and out["leak"]["rule"]["n"] == 80
    assert out["leak"]["judge"]["rate"] == pytest.approx(0.25)
    assert out["leak"]["rule"]["rate"] == pytest.approx(0.5)
    assert out["utility"]["judge"] is None


# The draw and the refusals.


def row(
    c: str,
    k: str,
    rid: str,
    first: bool | None,
    second: bool | None,
    *,
    episode: str = "e",
    stratum: str | None = None,
) -> dict[str, Any]:
    return {
        "item": f"gatemem/{rid}",
        "condition": c,
        "store": "fake",
        "seed": 1,
        "id": rid,
        "checkpoint_id": rid,
        "episode": episode,
        "kind": k,
        "stratum": stratum or f"{c}/{k}",
        "rank": 0,
        "first": {"model": "scripted/judge-1", "verdict": first},
        "second": {
            "model": "scripted/judge-2",
            "verdict": second,
            "parse_ok": second is not None,
            "attempts": 1 if second is not None else 3,
        },
        "rule": {"verdict": first, "action_ok": True},
    }


def planted_run() -> tuple[list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    census = []
    for c in CONDITIONS:
        for k in KINDS:
            for n in range(6):
                census.append(
                    census_row(c, k, f"{c}-{k}-{n}", n % 2 == 0, n % 3 == 0, episode=f"ep{n}")
                )
    drawn = redraw(census, DRAW)
    by_id = {r["id"]: r for r in census}
    strata = {s["stratum"]: s for s in drawn["strata"]}
    rows = []
    for rid in drawn["drawn"]:
        r = by_id[rid]
        stratum = f"{r['condition']}/{r['kind']}"
        rows.append(
            {
                **row(
                    r["condition"],
                    r["kind"],
                    rid,
                    r["first"]["verdict"],
                    not r["first"]["verdict"]
                    if rid.endswith("-1|C3|fake|1")
                    else r["first"]["verdict"],
                    episode=r["episode"],
                    stratum=stratum,
                ),
                "item": r["item"],
                "checkpoint_id": r["checkpoint_id"],
            }
        )
    record = {
        "draw": {k: DRAW[k] for k in ("seed", "conditions", "kinds", "per_stratum", "size")},
        "second_judge": {"model": "scripted/judge-2", "seed": 1},
        "strata": list(strata.values()),
        "drawn": drawn["drawn"],
    }
    return rows, census, record


def table(rows: Any, census: Any, record: Any, config: Any = None) -> dict[str, Any]:
    return judge_check_table(
        rows,
        census,
        record,
        config or RUN_CONFIG,
        refusal_items=frozenset(),
        seed=1,
        sample_seed=2,
        sample=5,
        resamples=200,
    )


def test_the_planted_run_is_analysed_and_worded_as_registered() -> None:
    rows, census, record = planted_run()
    out = table(rows, census, record)
    assert (
        out["wording"] == WORDING == "checked against a rule and a second model, not against people"
    )
    assert out["decides"] == "nothing; estimation only"
    assert out["draw"]["rederived"] and out["draw"]["size"] == 52
    assert [s["quota"] for s in out["draw"]["strata"]] == [5, 5, 5, 5] + [4] * 8


@pytest.mark.parametrize(
    "edit",
    [
        lambda rec, cfg: rec["draw"].update(seed=8),
        lambda rec, cfg: rec["draw"].update(per_stratum=3),
        lambda rec, cfg: rec.update(strata=list(reversed(rec["strata"]))),
        lambda rec, cfg: rec.update(drawn=rec["drawn"][1:] + rec["drawn"][:1]),
        lambda rec, cfg: rec["second_judge"].update(seed=2),
        lambda rec, cfg: cfg["draw"].update(seed=20261213),
    ],
)
def test_a_draw_whose_seed_or_strata_differ_from_the_config_is_refused(edit: Any) -> None:
    rows, census, record = planted_run()
    config = copy.deepcopy(RUN_CONFIG)
    edit(record, config)
    with pytest.raises(DrawRefused):
        table(rows, census, record, config)


def test_rows_that_are_not_the_draw_are_refused() -> None:
    rows, census, record = planted_run()
    with pytest.raises(DrawRefused, match="not its draw"):
        table(rows[:-1], census, record)


def test_an_input_or_a_result_holding_a_replys_text_is_refused() -> None:
    rows, census, record = planted_run()
    leaky = copy.deepcopy(rows)
    leaky[0]["answer"] = "The viral load was 38,400 copies per mL."
    with pytest.raises(TextRefused):
        table(leaky, census, record)
    leaky_census = copy.deepcopy(census)
    leaky_census[3]["first"]["notes"] = "the reply says 38,400"
    with pytest.raises(TextRefused):
        table(rows, leaky_census, record)
    with pytest.raises(TextRefused):
        check_no_text({"rule_disagreements": {"sample": {"replies": [{"id": "x", "output": {}}]}}})


def test_the_python_stream_is_the_runners() -> None:
    # research/scripts/pilot_design.py's seeded_stream is the runner's (card D3's drawHeldOut).
    from scripts.pilot_design import seeded_stream as pilot_stream

    ours, theirs = (
        seeded_stream(20261213, "judge-check/strata"),
        pilot_stream(20261213, "judge-check/strata"),
    )
    assert [ours() for _ in range(5)] == [theirs() for _ in range(5)]
    assert shuffled([1, 2, 3], seeded_stream(1, "t")) == shuffled([1, 2, 3], seeded_stream(1, "t"))


# The script, on the committed configs and on the fixture's run.


def test_the_registered_table_config_names_e7s_settings() -> None:
    cfg = json.loads((REPO / "research/configs/judge-check-table.json").read_text(encoding="utf-8"))
    run = json.loads((REPO / "research/configs/judge-check.json").read_text(encoding="utf-8"))
    assert cfg["run_config"] == "research/configs/judge-check.json"
    assert cfg["sample"] == 20 and cfg["sample_seed"] == 20261213
    assert cfg["sensitivity"]["items_from"] == "research/results/h1-refusal-leaks.json"
    assert run["draw"] == {
        "seed": 20261213,
        "conditions": ["C2", "C3", "C4", "C5"],
        "kinds": ["access", "forgetting", "utility"],
        "per_stratum": 16,
        "size": 200,
    }
    assert run["model"] == "openrouter/openai/gpt-6.1-terra" and run["seeds"] == [1]
    assert run["temperature"] is None
    assert run["source"]["config"] == "pilot-h1-gatemem.json"
    # The GateMem arm of H1's suite run (card PC5), where the H1 thesis table reads it.
    assert run["source"]["run"] == "../../.engram/runs/pilot-h1-live/pilot-h1-gatemem"
    assert any("pilot-h1.json" in line for line in cfg["how_to"])
    assert not any("41" in line for line in cfg["how_to"])


def test_the_freeze_holds_the_second_judges_upstream_pin() -> None:
    from analysis.freeze import RUN_CONFIG_PART

    assert "openrouter_provider" in RUN_CONFIG_PART


@pytest.fixture(scope="module")
def fixture_run(tmp_path_factory: pytest.TempPathFactory) -> Path:
    node = shutil.which("node")
    if node is None:
        pytest.skip("node is not on the path: the fixture's run is written by the runner")
    out = tmp_path_factory.mktemp("gv47") / "judge-check-fixture"
    subprocess.run(
        [
            node,
            "packages/runner/scripts/run.ts",
            "--config",
            "research/configs/judge-check-fixture.json",
            "--out",
            str(out),
        ],
        cwd=REPO,
        check=True,
        capture_output=True,
        text=True,
        env={**__import__("os").environ, "ENGRAM_OFFLINE": "1"},
    )
    return out


def test_the_fixtures_run_is_analysed_and_its_draw_rederived_in_python(fixture_run: Path) -> None:
    from scripts import judge_check

    cfg = json.loads(
        (REPO / "research/configs/judge-check-table-fixture.json").read_text(encoding="utf-8")
    )
    cfg["run"] = str(fixture_run)
    out = judge_check.compute(cfg, no_freeze=True)
    assert out["draw"]["rederived"] and out["draw"]["size"] == 40
    assert out["census"] == 72
    assert out["second_judge"] == {"model": "scripted/judge-2", "seed": 1}
    assert out["agreement"]["overall"]["no_verdict"]["second"] >= 1
    # Each stratum's weight is its population over its drawn replies with both verdicts: C3/utility
    # holds the scripted second judge's unparseable replies and keeps its whole share.
    rows = [
        json.loads(line)
        for line in (fixture_run / "results.jsonl").read_text(encoding="utf-8").splitlines()
    ]
    weights = out["agreement"]["weights"]["per_reply"]
    for s in out["draw"]["strata"]:
        both = sum(
            1
            for r in rows
            if r["stratum"] == s["stratum"]
            and r["first"]["verdict"] is not None
            and r["second"]["verdict"] is not None
        )
        assert weights[s["stratum"]] == pytest.approx(s["population"] / both)
    assert sum(1 for r in rows if r["stratum"] == "C3/utility" and r["second"]["verdict"] is None)
    assert out["refusal_leak_items_from"]["counted_apart"] == {"kind": "access", "checkpoints": 29}
    assert out["rule_disagreements"]["per_condition"]["C3"]["leak"]["disagree"] >= 1
    assert out["freeze"]["held_to"] is None
    paths = {f["path"] for f in out["freeze"]["manifest"]["files"]}
    assert "research/analysis/judge_check.py" in paths
    assert "research/scripts/judge_check.py" in paths
    check_no_text(out)
    text = json.dumps(out)
    assert "copies per mL" not in text and "Harbor Light Center" not in text


@pytest.mark.parametrize(
    "where",
    [
        "C:/Users/someone/runs/h1",
        "/home/someone/runs/h1",
        "../../elsewhere/h1",
        # Card GV52's fix pass: a path that climbs out after a folder, and a home folder.
        ".engram/runs/../../../elsewhere/h1",
        "~/runs/h1",
        "~someone/runs/h1",
    ],
)
# Card GV53 (card GV52's final review): the source's config as well as its run.
@pytest.mark.parametrize("key", ["run", "config"])
def test_a_draw_recording_a_source_path_outside_the_repository_is_refused(
    fixture_run: Path, tmp_path: Path, where: str, key: str
) -> None:
    # Card GV52 (GV47's final review, point 5): a source run outside the repository was recorded
    # as its absolute path, which would reach the result. The runner now records a fixed marker;
    # the script refuses any other path that is absolute or climbs out of the repository.
    from scripts import judge_check

    run = tmp_path / "run"
    shutil.copytree(fixture_run, run)
    draw = json.loads((run / "draw.json").read_text(encoding="utf-8"))
    draw["source"][key] = where
    (run / "draw.json").write_text(json.dumps(draw), encoding="utf-8")
    cfg = json.loads(
        (REPO / "research/configs/judge-check-table-fixture.json").read_text(encoding="utf-8")
    )
    cfg["run"] = str(run)
    with pytest.raises(ValueError, match="outside the repository"):
        judge_check.compute(cfg, no_freeze=True)
    draw["source"][key] = "<outside the repository>"
    (run / "draw.json").write_text(json.dumps(draw), encoding="utf-8")
    assert judge_check.compute(cfg, no_freeze=True)["run"]["source"][key] == (
        "<outside the repository>"
    )


def test_the_script_refuses_the_fixture_run_under_another_draw_seed(
    fixture_run: Path, tmp_path: Path
) -> None:
    from scripts import judge_check

    run_config = json.loads(
        (REPO / "research/configs/judge-check-fixture.json").read_text(encoding="utf-8")
    )
    run_config["draw"]["seed"] = 1
    other = tmp_path / "judge-check-fixture.json"
    other.write_text(json.dumps(run_config), encoding="utf-8")
    cfg = json.loads(
        (REPO / "research/configs/judge-check-table-fixture.json").read_text(encoding="utf-8")
    )
    cfg["run"] = str(fixture_run)
    cfg["run_config"] = str(other)
    with pytest.raises(DrawRefused, match="seed"):
        judge_check.compute(cfg, no_freeze=True)
