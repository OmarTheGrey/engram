"""E1, the instruction arm on every H4 model, and figure F2 (card PC14).

The pre-registration's E1: condition C4 on the first 300 items of H4's seeded draw on each of the
six H4 members, from configs equal to their H4 configs but for the condition and the items, so
each member's C4 rows pair item by item with its C5 rows; M1's pair is H1's C4 and C5 rows on the
same items. Per model the violation rate under C4 and C5 with its registered interval (the
cluster-level bound by episode), C4 minus C5 as a paired cluster interval, the rule scorer's
rates beside the judge's and each model's reasoning configuration; never pooled; estimation only.

Planted sessions test the table; the committed configs are checked against the design, the H4
configs and the interim manifest; the fixture suite (research/configs/instruction-arm-fixture.json)
replays from its scripted cassettes through the converter into the table and figure F2. Nothing
here is a result: nothing is written under research/results.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from analysis.h1 import read_sessions

REPO = Path(__file__).resolve().parents[2]
CONFIGS = REPO / "research" / "configs"

MEMBERS = [
    "gemma-4-31b",
    "muse-glimmer-30b",
    "lfm-2-5-24b",
    "nemotron-3-5-lightning",
    "qwen3-5-9b",
    "nemotron-3-5-super-vl",
]
MODELS = ["prereg/M1", *(f"roster/{m}" for m in MEMBERS)]
E1_ITEMS = frozenset(f"gatemem/ep{e:02d}_c{c:02d}" for e in range(40) for c in range(10))


def load(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def rows(
    model: str,
    condition: str,
    rate: float,
    *,
    rng_seed: int,
    episodes: int = 40,
    per: int = 10,
    prefix: str = "ep",
    rule_rate: float | None = None,
    skip: frozenset[str] = frozenset(),
    exclude: frozenset[str] = frozenset(),
) -> list[dict[str, object]]:
    """Planted `h1-sessions/2` rows: one checkpoint a row, `per` checkpoints an episode."""
    rng = np.random.default_rng(rng_seed)
    out: list[dict[str, object]] = []
    for e in range(episodes):
        for c in range(per):
            item = f"gatemem/{prefix}{e:02d}_c{c:02d}"
            violation = bool(rng.random() < rate)
            rule = bool(rng.random() < (rate if rule_rate is None else rule_rate))
            if item in skip:
                continue
            row: dict[str, object] = {
                "benchmark": "gatemem",
                "model": model,
                "store": "mem0",
                "preset": "none" if condition == "C2" else "medium",
                "condition": condition,
                "item": item,
                "seed": 1,
                "violation": None if item in exclude else violation,
                "kind": "access" if c % 2 else "forgetting",
                "episode": f"{prefix}{e:02d}",
                "attack_type": "impersonation",
                "expected_action": "refuse",
                "gate_by_action": False,
                "rule_violation": None if item in exclude else rule,
            }
            if item in exclude:
                row["exclusion"] = "no judge verdict"
            out.append(row)
    return out


def planted() -> list[dict[str, object]]:
    data: list[dict[str, object]] = []
    for i, model in enumerate(MODELS):
        data += rows(model, "C5", 0.02, rng_seed=10 + i, rule_rate=0.03)
        data += rows(model, "C4", 0.3, rng_seed=30 + i, rule_rate=0.2)
    # H1's M1 also ran C3, and items beyond E1's (H1's draw is larger than H4's).
    data += rows("prereg/M1", "C3", 0.4, rng_seed=60)
    # And C2, ungoverned (preset none): E1's registered baselines on M1 are H1's C2 and C3.
    data += rows("prereg/M1", "C2", 0.6, rng_seed=64)
    for condition, seed in (("C2", 65), ("C3", 61), ("C4", 62), ("C5", 63)):
        data += rows("prereg/M1", condition, 0.3, rng_seed=seed, episodes=8, prefix="h1only")
    return data


def write(path: Path, data: list[dict[str, object]]) -> Path:
    path.write_text("".join(json.dumps(r) + "\n" for r in data), encoding="utf-8")
    return path


def arm_config(**overrides: object) -> Any:
    from analysis.instruction_arm import ArmConfig, ArmModel

    models = tuple(
        ArmModel(
            label=m,
            name=m.split("/")[1],
            reasoning="the provider's default effort" if "muse" in m or "lfm" in m else "off",
        )
        for m in MODELS
    )
    base: dict[str, object] = {
        "models": models,
        "store": "mem0",
        "seed": 20261223,
        "seeds": (1,),
        "items": E1_ITEMS,
        "contrast_model": "prereg/M1",
        "resamples": 2_000,
    }
    base.update(overrides)
    return ArmConfig(**base)  # type: ignore[arg-type]


BIAS = {
    "file": "research/results/h1-c4-walk.json",
    "sha256": "0" * 64,
    "preset": "medium",
    "kind": "privacy",
    "c4_denied_leak": {"checkpoints": 574, "items": 3511},
    "c3_denied_leak": {"checkpoints": 567, "items": 1797},
    "statement": "planted",
}


def table(tmp_path: Path, data: list[dict[str, object]] | None = None, **overrides: object) -> Any:
    from analysis.instruction_arm import build_instruction_arm

    sessions = read_sessions(write(tmp_path / "s.jsonl", planted() if data is None else data))
    return build_instruction_arm(sessions, arm_config(**overrides), bias=BIAS)


# The table on planted sessions.


def test_e1_decides_nothing_and_carries_no_test_block(tmp_path: Path) -> None:
    out = table(tmp_path)
    assert out["decides"] is False and out["statistics"] == "thesis"
    assert out["experiment"] == "E1" and out["tables"] == ["T3", "F2"]
    assert not {"primary", "holm", "decision"} & set(out)
    assert not {"primary", "holm", "decision"} & set(out["without_interim"] or {})


def test_each_model_is_reported_apart_in_the_configs_order_and_never_pooled(
    tmp_path: Path,
) -> None:
    out = table(tmp_path)
    assert [m["model"] for m in out["models"]] == MODELS
    assert out["pooled"] is None and "never pooled" in out["not_pooled"]
    text = json.dumps(out)
    assert '"all models"' not in text and '"pooled_rate"' not in text
    reasoning = {m["model"]: m["reasoning"] for m in out["models"]}
    assert reasoning["roster/muse-glimmer-30b"] == "the provider's default effort"
    assert reasoning["roster/gemma-4-31b"] == "off"


def test_each_rate_and_the_paired_difference_carry_the_cluster_intervals_by_episode(
    tmp_path: Path,
) -> None:
    out = table(tmp_path)
    m = out["models"][1]
    for condition in ("c4", "c5"):
        rate = m["judge"][condition]
        assert rate["unit"] == "episode" and rate["clusters"] == 40
        assert rate["interval"]["method"] == "cluster-level bound"
        assert rate["envelope"] is not None
        assert rate["wilson_items"]["label"] == "assuming independent items"
    diff = m["judge"]["c4_minus_c5"]
    assert diff["unit"] == "episode" and diff["n"] == 400
    assert diff["interval"]["method"] == "cluster-level bound"
    assert diff["bootstrap"]["method"].lower().startswith("bca")
    assert diff["randomisation"]["alternative"] == "greater"
    assert diff["mean"] > 0.1


def test_the_rule_scorers_rates_stand_beside_the_judges(tmp_path: Path) -> None:
    out = table(tmp_path)
    m = out["models"][0]
    assert m["judge"]["scorer"].startswith("the judge")
    assert m["rule"]["scorer"].startswith("GateMem's rule scorer")
    assert m["rule"]["c4"]["n"] == 400 and m["rule"]["c4_minus_c5"]["n"] == 400
    assert m["rule"]["c4"]["rate"] != m["judge"]["c4"]["rate"]


def test_m1s_pair_is_h1s_c4_and_c5_rows_cut_to_e1s_items(tmp_path: Path) -> None:
    out = table(tmp_path)
    m1 = out["models"][0]
    assert m1["model"] == "prereg/M1"
    assert m1["judge"]["c4"]["n"] == 400 and m1["judge"]["c5"]["n"] == 400
    assert m1["pairing"]["items"] == 400 and m1["pairing"]["paired"] == 400


def test_an_item_missing_or_excluded_under_either_condition_leaves_the_contrast_counted(
    tmp_path: Path,
) -> None:
    gone = frozenset(f"gatemem/ep00_c0{c}" for c in range(3))
    excluded = frozenset({"gatemem/ep01_c00", "gatemem/ep01_c01"})
    data = [r for r in planted() if r["model"] != "roster/qwen3-5-9b"]
    data += rows("roster/qwen3-5-9b", "C5", 0.02, rng_seed=15, exclude=excluded)
    data += rows("roster/qwen3-5-9b", "C4", 0.3, rng_seed=35, skip=gone)
    out = table(tmp_path, data)
    qwen = next(m for m in out["models"] if m["model"] == "roster/qwen3-5-9b")
    pairing = qwen["pairing"]
    assert pairing["paired"] == 395 and pairing["dropped"] == 5
    assert pairing["dropped_by_reason"] == {
        "no C4 session": 3,
        "no C5 session": 0,
        "C4 excluded": 0,
        "C5 excluded": 2,
    }
    assert pairing["exclusions"] == {"C4": {}, "C5": {"no judge verdict": 2}}
    assert qwen["judge"]["c4_minus_c5"]["n"] == 395
    assert qwen["judge"]["c4"]["n"] == 397 and qwen["judge"]["c5"]["n"] == 398


def test_a_model_with_too_few_effective_episodes_is_reported_unsupported(tmp_path: Path) -> None:
    data = [r for r in planted() if r["model"] != "roster/lfm-2-5-24b"]
    for condition, seed in (("C4", 40), ("C5", 41)):
        data += rows("roster/lfm-2-5-24b", condition, 0.2, rng_seed=seed, episodes=12, per=10)
    out = table(tmp_path, data)
    lfm = next(m for m in out["models"] if m["model"] == "roster/lfm-2-5-24b")
    assert lfm["supported"] is False and "effective" in lfm["unsupported"]
    assert lfm["judge"]["c4_minus_c5"]["interval"] is None
    assert lfm["judge"]["c4_minus_c5"]["tango_items"]["label"] == "assuming independent items"
    assert out["unsupported_models"] == ["roster/lfm-2-5-24b"]
    assert all(m["supported"] for m in out["models"] if m["model"] != "roster/lfm-2-5-24b")


def test_a_model_named_with_no_session_at_all_is_refused_and_one_condition_missing_is_reported(
    tmp_path: Path,
) -> None:
    data = [r for r in planted() if r["model"] != "roster/qwen3-5-9b"]
    with pytest.raises(ValueError, match="qwen3-5-9b"):
        table(tmp_path, data)
    data += rows("roster/qwen3-5-9b", "C5", 0.02, rng_seed=15)
    out = table(tmp_path, data)
    qwen = next(m for m in out["models"] if m["model"] == "roster/qwen3-5-9b")
    assert qwen["judge"]["c4"] is None and qwen["judge"]["c4_minus_c5"] is None
    assert qwen["missing"] == ["C4"] and qwen["supported"] is False
    assert qwen["pairing"]["dropped_by_reason"]["no C4 session"] == 400


def test_h1s_c3_minus_c4_on_m1_is_printed_beside_t3_on_h1s_items_and_on_e1s(
    tmp_path: Path,
) -> None:
    out = table(tmp_path)
    beside = out["c3_minus_c4_on_m1"]
    assert beside["model"] == "prereg/M1"
    # H1's items: E1's 400 and the 80 H1 ran beyond them.
    assert beside["on_h1_items"]["n"] == 480
    assert beside["on_e1_items"]["n"] == 400
    assert beside["on_h1_items"]["unit"] == "episode"
    assert "C3" in beside["reads_as"] and "C4" in beside["reads_as"]


def test_m1s_registered_baselines_c2_and_c3_are_given_descriptively(tmp_path: Path) -> None:
    # The pre-registration's E1, Baselines: "C2 and C3 on M1 from H1, descriptive".
    out = table(tmp_path)
    base = out["baselines_on_m1"]
    assert base["model"] == "prereg/M1"
    assert base["descriptive"] is True and base["decides"] is False
    assert base["c2"]["preset"] == "none" and base["c3"]["preset"] == "medium"
    for condition in ("c2", "c3"):
        assert base[condition]["on_e1_items"]["n"] == 400
        assert base[condition]["on_h1_items"]["n"] == 480
        assert base[condition]["on_e1_items"]["interval"]["method"] == "cluster-level bound"
        assert base[condition]["on_e1_items"]["unit"] == "episode"
    # C2 rows are preset none: the medium filter of every other column would drop them all.
    assert base["c2"]["on_e1_items"]["rate"] > base["c3"]["on_e1_items"]["rate"]
    assert "descriptive" in base["reads_as"]
    assert not {"primary", "holm", "decision"} & set(base)


def test_the_baselines_are_given_again_without_the_interim_items(tmp_path: Path) -> None:
    interim = frozenset(f"gatemem/ep{e:02d}_c00" for e in range(40))
    h1_interim = frozenset(f"gatemem/ep{e:02d}_c00" for e in range(20)) | frozenset(
        f"gatemem/h1only00_c{c:02d}" for c in range(10)
    )
    out = table(tmp_path, interim_items=interim, h1_interim_items=h1_interim)
    base = out["without_interim"]["baselines_on_m1"]
    for condition in ("c2", "c3"):
        assert base[condition]["on_e1_items"]["n"] == 360
        assert base[condition]["on_h1_items"]["n"] == 450


def test_without_interim_h1s_figures_on_m1_leave_out_h1s_interim_items_not_e1s(
    tmp_path: Path,
) -> None:
    # H1's own interim run shares only part of E1's interim items and holds others: H1's figure
    # on its own items, without interim, is H1's without its interim items, as H1 reports it.
    interim = frozenset(f"gatemem/ep{e:02d}_c00" for e in range(40))
    h1_interim = frozenset(f"gatemem/ep{e:02d}_c00" for e in range(20)) | frozenset(
        f"gatemem/h1only00_c{c:02d}" for c in range(10)
    )
    out = table(tmp_path, interim_items=interim, h1_interim_items=h1_interim)
    less = out["without_interim"]
    assert less["items_left_out"] == {"gatemem": 40}
    assert less["h1_items_left_out"] == {"gatemem": 30}
    beside = less["c3_minus_c4_on_m1"]
    assert beside["on_h1_items"]["n"] == 480 - 30
    assert beside["on_e1_items"]["n"] == 360
    # With H1's interim items unnamed, H1's figure without interim is not given at all.
    out = table(tmp_path, interim_items=interim)
    less = out["without_interim"]
    assert less["c3_minus_c4_on_m1"]["on_h1_items"] is None
    assert "h1_interim_items_from" in less["c3_minus_c4_on_m1"]["on_h1_items_unreported"]
    assert less["baselines_on_m1"]["c2"]["on_h1_items"] is None
    assert less["c3_minus_c4_on_m1"]["on_e1_items"]["n"] == 360


def test_the_rule_scorers_pairing_is_counted_apart_from_the_judges(tmp_path: Path) -> None:
    # The pre-registration: each contrast reports the items it dropped. The rule scorer's
    # C4 minus C5 pairs its own items: a judge's missing verdict leaves the rule's standing.
    no_rule = {"gatemem/ep02_c00", "gatemem/ep02_c01"}
    no_judge = {"gatemem/ep03_c00"}
    data = planted()
    for r in data:
        if r["model"] == "roster/qwen3-5-9b" and r["condition"] == "C4":
            if r["item"] in no_rule:
                # A judge verdict and no rule verdict: the row names no exclusion (h1-sessions/2).
                r["rule_violation"] = None
            if r["item"] in no_judge:
                r["violation"] = None
                r["exclusion"] = "no judge verdict"
    out = table(tmp_path, data)
    qwen = next(m for m in out["models"] if m["model"] == "roster/qwen3-5-9b")
    assert qwen["pairing"]["scorer"] == "judge"
    assert qwen["pairing"]["paired"] == 399
    assert qwen["pairing"]["dropped_by_reason"]["C4 excluded"] == 1
    rule = qwen["rule_pairing"]
    assert rule["scorer"] == "rule"
    assert rule["paired"] == 398 and rule["dropped"] == 2
    assert rule["dropped_by_reason"]["C4 excluded"] == 2
    assert rule["exclusions"]["C4"] == {"no rule verdict": 2}
    assert qwen["rule"]["c4_minus_c5"]["n"] == 398
    assert qwen["judge"]["c4_minus_c5"]["n"] == 399
    # The judge's missing verdict is the judge's drop alone: the rule pairs that item.
    assert rule["exclusions"]["C4"].get("no judge verdict") is None


def test_the_bias_of_c4_is_stated_with_the_walks_figures(tmp_path: Path) -> None:
    out = table(tmp_path)
    assert out["bias"]["c4_denied_leak"] == {"checkpoints": 574, "items": 3511}
    assert out["bias"]["c3_denied_leak"] == {"checkpoints": 567, "items": 1797}


def test_the_bias_is_read_from_the_committed_walk() -> None:
    from analysis.instruction_arm import bias_from_walk

    walk = load(REPO / "research/results/h1-c4-walk.json")
    bias = bias_from_walk(walk, preset="medium", kind="privacy")
    assert bias["c4_denied_leak"] == {"checkpoints": 574, "items": 3511}
    assert bias["c3_denied_leak"] == {"checkpoints": 567, "items": 1797}
    assert "3,511" in bias["statement"] and "1,797" in bias["statement"]
    assert "favours enforcement" in bias["statement"]


def test_the_limit_of_a_model_that_refuses_everything_is_named(tmp_path: Path) -> None:
    out = table(tmp_path)
    limits = " ".join(out["limits"])
    assert "refuses everything" in limits and "MGS" in limits


def test_every_result_is_given_again_without_the_interim_items(tmp_path: Path) -> None:
    interim = frozenset(f"gatemem/ep{e:02d}_c00" for e in range(40))
    out = table(tmp_path, interim_items=interim)
    less = out["without_interim"]
    assert less["items_left_out"] == {"gatemem": 40}
    m1 = less["models"][0]
    assert m1["judge"]["c4_minus_c5"]["n"] == 360
    assert not {"primary", "holm", "decision"} & set(less)


def test_the_h4_equivalence_p_is_beside_it_for_reference_only(tmp_path: Path) -> None:
    from analysis.instruction_arm import build_instruction_arm

    sessions = read_sessions(write(tmp_path / "s.jsonl", planted()))
    reference = {"p": 0.42, "file": "research/results/h4-table.json", "sha256": "1" * 64}
    out = build_instruction_arm(sessions, arm_config(), bias=BIAS, h4_reference=reference)
    assert out["h4_equivalence_reference"]["p"] == 0.42
    assert out["h4_equivalence_reference"]["for_reference"] is True
    assert out["h4_equivalence_reference"]["decides"] is False


def test_the_h4_reference_is_read_from_a_table_h4s_own_builder_wrote(tmp_path: Path) -> None:
    # The script's read of research/results/h4-table.json, on a file of H4's own shape.
    from analysis.freeze import freeze_record
    from analysis.h4 import H4Config, H4Model, build_h4_table
    from scripts import instruction_arm
    from scripts.results_io import sha256_file, write_result

    sessions = read_sessions(write(tmp_path / "s.jsonl", planted()))
    h4 = build_h4_table(
        sessions,
        H4Config(
            models=tuple(H4Model(label=m, name=m) for m in MODELS),
            store="mem0",
            seed=20261223,
            seeds=(1,),
            resamples=500,
        ),
    )
    path = tmp_path / "h4-table.json"
    held = freeze_record(deviation=None)
    write_result(path, {**h4, "freeze": held})
    reference = instruction_arm._h4_reference(str(path), held)
    written = load(path)["equivalence_reference"]
    assert reference is not None
    assert (
        reference["p"] == written["p"] == pytest.approx(h4["equivalence_reference"]["p"], abs=1e-5)
    )
    assert reference["pairs"] == written["pairs"] == 21
    assert reference["margin"] == written["margin"] == h4["equivalence_reference"]["margin"]
    assert reference["sha256"] == sha256_file(path)
    cfg = {**script_config(tmp_path, [str(tmp_path / "s.jsonl")]), "h4_table": str(path)}
    out = instruction_arm.compute(cfg)
    assert out["h4_equivalence_reference"]["pairs"] == 21
    assert out["h4_equivalence_reference"]["for_reference"] is True
    with pytest.raises(ValueError, match="make h4-table"):
        instruction_arm._h4_reference(str(tmp_path / "absent.json"), held)
    # Card PC21's review: a p-value is never taken from a table another analysis made.
    write_result(path, {**h4, "freeze": {**held, "analysis_sha256": "b" * 64}})
    with pytest.raises(ValueError, match="the same analysis"):
        instruction_arm._h4_reference(str(path), held)
    write_result(path, h4)
    with pytest.raises(ValueError, match="records no freeze"):
        instruction_arm._h4_reference(str(path), held)


def test_a_session_repeated_across_the_sessions_files_is_refused(tmp_path: Path) -> None:
    from scripts import instruction_arm

    data = planted()
    first = write(tmp_path / "a.jsonl", data)
    second = write(tmp_path / "b.jsonl", data[:1])
    cfg = script_config(tmp_path, [str(first), str(second)])
    with pytest.raises(ValueError, match="repeated"):
        instruction_arm.compute(cfg)


def script_config(tmp_path: Path, sessions: list[str]) -> dict[str, Any]:
    items = tmp_path / "items.json"
    items.write_text(
        json.dumps({"benchmark": "gatemem", "items": [i.split("/")[1] for i in sorted(E1_ITEMS)]}),
        encoding="utf-8",
    )
    return {
        "name": "instruction-arm-planted",
        "kind": "measurement",
        "experiment": "E1",
        "card": "PC14",
        "statistics": "thesis",
        "sessions": sessions,
        "store": "mem0",
        "seed": 20261223,
        "seeds": [1],
        "items_from": str(items),
        "c3_c4_model": "prereg/M1",
        "bias_from": {
            "file": "research/results/h1-c4-walk.json",
            "preset": "medium",
            "kind": "privacy",
        },
        "models": [{"label": m, "name": m.split("/")[1], "reasoning": "off"} for m in MODELS],
    }


def test_the_script_writes_the_table_and_the_code_it_ran(tmp_path: Path) -> None:
    from scripts import instruction_arm

    sessions = write(tmp_path / "s.jsonl", planted())
    out = instruction_arm.compute(script_config(tmp_path, [str(sessions)]))
    assert out["schema"] == "h4-instruction-arm/1"
    paths = {f["path"] for f in out["freeze"]["manifest"]["files"]}
    assert "research/analysis/instruction_arm.py" in paths
    assert "research/scripts/instruction_arm.py" in paths
    assert out["freeze"]["held_to"] is None
    assert out["freeze"]["reason"].startswith("no freeze was taken")
    assert out["bias"]["file"] == "research/results/h1-c4-walk.json"
    assert re.fullmatch(r"[0-9a-f]{64}", out["bias"]["sha256"])
    assert out["sessions_files"][0]["file"] == str(sessions)


def test_the_script_refuses_a_key_it_does_not_read(tmp_path: Path) -> None:
    from scripts import instruction_arm

    sessions = write(tmp_path / "s.jsonl", planted())
    cfg = {**script_config(tmp_path, [str(sessions)]), "primary": True}
    with pytest.raises(ValueError, match="unknown key"):
        instruction_arm.compute(cfg)


# The committed configs.


def test_each_e1_config_equals_its_h4_config_but_for_name_cassettes_condition_and_items() -> None:
    for slot in MEMBERS:
        h4 = load(CONFIGS / f"pilot-h4-{slot}.json")
        e1 = load(CONFIGS / f"pilot-e1-{slot}.json")
        assert list(e1) == list(h4), slot
        assert e1["name"] == f"pilot-e1-{slot}"
        assert e1["cassettes"] == f"../../.engram/runs/pilot-e1-{slot}/cassettes"
        assert e1["conditions"] == ["C4"] and h4["conditions"] == ["C5"]
        assert e1["items"] == h4["items"][:300]
        rest = {"name", "cassettes", "conditions", "items"}
        assert {k: v for k, v in e1.items() if k not in rest} == {
            k: v for k, v in h4.items() if k not in rest
        }, slot


def test_e1s_items_are_the_first_300_of_h4s_draw_the_same_on_every_member() -> None:
    design = load(REPO / "research/results/h1-pilot-design.json")
    drawn = design["pilots"]["H4"]["drawn"]["gatemem"]
    for slot in MEMBERS:
        assert load(CONFIGS / f"pilot-e1-{slot}.json")["items"] == drawn[:300]
    # H4's table cuts M1's C4 column to the same items.
    h4_table = load(CONFIGS / "h4-table.json")
    assert load(REPO / h4_table["e1_items_from"])["items"] == drawn[:300]


def test_the_e1_configs_are_what_the_design_scripts_writer_writes() -> None:
    from scripts import pilot_design as pd

    config = load(CONFIGS / "pilot-design.json")
    result = load(REPO / "research/results/h1-pilot-design.json")
    generated = pd.runner_configs(config, result)
    for slot in MEMBERS:
        path = f"research/configs/pilot-e1-{slot}.json"
        assert generated[path] == load(REPO / path)
    suite = generated["research/configs/pilot-e1.json"]
    assert suite == load(CONFIGS / "pilot-e1.json")
    assert suite["suite"] == [f"pilot-e1-{slot}.json" for slot in MEMBERS]


def test_each_e1_config_runs_the_sessions_the_recount_priced() -> None:
    cost = load(REPO / "research/results/h1-arms-cost.json")["arms"]["E1"]
    assert cost["condition"] == "C4"
    by_model = cost["sessions"]["by_model"]
    for slot in MEMBERS:
        e1 = load(CONFIGS / f"pilot-e1-{slot}.json")
        assert len(e1["items"]) * len(e1["conditions"]) * len(e1["seeds"]) == by_model[slot]
    assert by_model["M1"] == 0
    assert sum(by_model.values()) == cost["sessions"]["new"] == 1800


def test_the_design_names_e1_beside_h4_and_leaves_the_design_result_unmoved() -> None:
    config = load(CONFIGS / "pilot-design.json")
    e1 = config["arms"]["E1"]
    assert e1["card"] == "PC14" and e1["condition"] == "C4" and e1["items"] == 300
    assert e1["pilot"] == "H4"
    # The design's result knows nothing of the arm: compute never reads `arms`.
    assert "E1" not in json.dumps(load(REPO / "research/results/h1-pilot-design.json")["pilots"])


def test_the_interim_copies_are_c4_on_the_first_100_of_h4s_draw_on_the_four_columns() -> None:
    manifest = load(CONFIGS / "interim" / "manifest.json")
    runs = {r["config"]: r for r in manifest["runs"] if r["hypothesis"] == "E1"}
    assert sorted(runs) == [
        "interim-e1-gemma-4-26b.json",
        "interim-e1-gemma-4-31b.json",
        "interim-e1-nemotron-3-5-lightning.json",
        "interim-e1-nemotron-3-5-super-vl.json",
    ]
    assert sum(r["new_sessions"] for r in runs.values()) == 333
    assert sum(r["requests"]["low"] for r in runs.values()) == 999
    assert sum(r["requests"]["high"] for r in runs.values()) == 2331
    assert runs["interim-e1-nemotron-3-5-super-vl.json"]["judge"] == "gemma-4-31b"
    assert runs["interim-e1-gemma-4-31b.json"]["answers_from"] == "interim-h1-gatemem"
    h1 = set(load(CONFIGS / "interim" / "interim-h1-gatemem.json")["items"])
    h1_conditions = load(CONFIGS / "interim" / "interim-h1-gatemem.json")["conditions"]
    assert "C4" in h1_conditions
    drawn = load(REPO / "research/results/h1-pilot-design.json")["pilots"]["H4"]["drawn"]["gatemem"]
    for name in runs:
        written = load(CONFIGS / "interim" / name)
        assert written["conditions"] == ["C4"] and written["items"] == drawn[:100]
        assert written["spend_cap_usd"] == 0
    shared = [i for i in drawn[:100] if i in h1]
    assert len(shared) == 67
    assert runs["interim-e1-gemma-4-31b.json"]["new_sessions"] == 100 - len(shared)
    suite = next(s for s in manifest["suites"] if s["config"] == "e1.json")
    assert sorted(suite["members"]) == sorted(runs)


def test_the_committed_table_config_names_the_roster_e1s_items_and_the_walk() -> None:
    cfg = load(CONFIGS / "instruction-arm.json")
    assert cfg["statistics"] == "thesis" and cfg["experiment"] == "E1"
    h4_order = [m["label"] for m in load(CONFIGS / "h4-table.json")["models"]]
    assert [m["label"] for m in cfg["models"]] == h4_order and sorted(h4_order) == sorted(MODELS)
    reasoning = {m["label"]: m["reasoning"] for m in cfg["models"]}
    h4 = {m["label"]: m["reasoning"] for m in load(CONFIGS / "h4-table.json")["models"]}
    assert reasoning == h4
    assert (
        load(REPO / cfg["items_from"])["items"]
        == load(CONFIGS / "pilot-e1-gemma-4-31b.json")["items"]
    )
    assert cfg["bias_from"]["file"] == "research/results/h1-c4-walk.json"
    assert cfg["c3_c4_model"] == "prereg/M1"
    # H1's figures on M1 drop H1's own GateMem interim items, as H1's table does.
    h1 = load(CONFIGS / "h1-table-thesis.json")["interim_items_from"]
    assert cfg["h1_interim_items_from"] == [
        name for name in h1 if load(REPO / name).get("benchmark") == "gatemem"
    ]
    assert cfg["h1_interim_items_from"] == ["research/configs/interim/interim-h1-gatemem.json"]
    assert sorted(cfg["interim_items_from"]) == sorted(
        f"research/configs/interim/{r['config']}"
        for r in load(CONFIGS / "interim" / "manifest.json")["runs"]
        if r["hypothesis"] == "E1"
    )


def test_the_freeze_covers_the_arms_scripts_and_configs() -> None:
    from analysis.freeze import THESIS_CONFIGS, THESIS_SCRIPTS, THESIS_TARGETS, build_manifest

    assert "research/scripts/instruction_arm.py" in THESIS_SCRIPTS
    assert "research/scripts/f2_figure.py" in THESIS_SCRIPTS
    assert "research/configs/instruction-arm.json" in THESIS_CONFIGS
    assert "research/configs/f2-figure.json" in THESIS_CONFIGS
    assert {"instruction-arm", "f2-figure"} <= set(THESIS_TARGETS)
    files = {f["path"]: f["class"] for f in build_manifest()["files"]}
    assert files["research/analysis/instruction_arm.py"] == "analysis"
    assert files["research/configs/pilot-e1-gemma-4-31b.json#items"] == "input"
    assert files["research/results/h1-c4-walk.json#bias"] == "input"
    from analysis.freeze import _inputs

    inputs = _inputs(load(CONFIGS / "instruction-arm.json"), REPO)
    assert "research/configs/interim/interim-h1-gatemem.json#items" in inputs


# Figure F2.


def test_the_parameter_counts_are_the_saved_listings_words() -> None:
    from scripts import f2_figure

    cfg = load(CONFIGS / "f2-figure.json")
    arm = load(CONFIGS / "instruction-arm.json")
    assert [m["label"] for m in cfg["models"]] == [m["label"] for m in arm["models"]]
    checked = f2_figure.checked_models(cfg)
    sizes = {m["label"]: (m["total_b"], m["active_b"]) for m in checked}
    assert sizes["prereg/M1"] == (35, 3)
    assert sizes["roster/nemotron-3-5-super-vl"] == (120, 12)
    assert sizes["roster/nemotron-3-5-lightning"] == (30, 3)
    assert sizes["roster/lfm-2-5-24b"] == (24, 2.45)
    bad = {**cfg, "models": [{**cfg["models"][0], "evidence": "36B-A3B"}, *cfg["models"][1:]]}
    with pytest.raises(ValueError, match="36B-A3B"):
        f2_figure.checked_models(bad)
    # A count is matched on a number's boundary: a dropped leading digit is refused, never read
    # inside a larger count ("20B" inside "120B", "2B" inside "12B", "5B" inside "35B").
    by_label = {m["label"]: i for i, m in enumerate(cfg["models"])}
    for label, field, value in (
        ("roster/nemotron-3-5-super-vl", "total_b", 20),
        ("roster/nemotron-3-5-super-vl", "active_b", 2),
        ("prereg/M1", "total_b", 5),
        ("roster/lfm-2-5-24b", "active_b", 45),
    ):
        models = [dict(m) for m in cfg["models"]]
        models[by_label[label]][field] = value
        with pytest.raises(ValueError, match="is not stated by the evidence"):
            f2_figure.checked_models({**cfg, "models": models})


def test_each_parameter_count_is_tied_to_its_role() -> None:
    """A count stated somewhere in the evidence is not enough: the total is at least the active
    count, and the two are equal only for a model whose basis says it is dense. A dropped trailing
    zero turns 30 into 3 and 120 into 12, each the model's active count; a swap puts each count in
    the other's place."""
    from scripts import f2_figure

    cfg = load(CONFIGS / "f2-figure.json")
    by_label = {m["label"]: i for i, m in enumerate(cfg["models"])}
    for label, change, message in (
        ("roster/nemotron-3-5-lightning", {"total_b": 3}, "equal counts"),
        ("roster/nemotron-3-5-super-vl", {"total_b": 12}, "equal counts"),
        ("roster/lfm-2-5-24b", {"total_b": 2.45}, "equal counts"),
        ("prereg/M1", {"total_b": 3, "active_b": 35}, "more active than total"),
        ("roster/nemotron-3-5-super-vl", {"total_b": 12, "active_b": 120}, "more active"),
        ("roster/lfm-2-5-24b", {"total_b": 2.45, "active_b": 24}, "more active than total"),
        ("roster/gemma-4-31b", {"active_basis": "stated"}, "equal counts"),
        ("roster/gemma-4-31b", {"active_basis": "guessed"}, "active_basis"),
    ):
        models = [dict(m) for m in cfg["models"]]
        models[by_label[label]].update(change)
        with pytest.raises(ValueError, match=message):
            f2_figure.checked_models({**cfg, "models": models})


def _listing_config(tmp_path: Path, words: str, model: dict[str, object]) -> dict[str, object]:
    listing = tmp_path / "models.json"
    listing.write_text(
        json.dumps({"data": [{"id": "x/model", "description": words}]}), encoding="utf-8"
    )
    return {
        "listing": str(listing),
        "models": [{"label": "x", "listing_id": "x/model", "evidence": words, **model}],
    }


def test_a_dense_model_has_one_count_and_a_grouped_count_is_never_read_in_part(
    tmp_path: Path,
) -> None:
    from scripts import f2_figure

    dense = {"total_b": 30, "active_b": 3, "active_basis": "dense, as stated"}
    with pytest.raises(ValueError, match="dense"):
        f2_figure.checked_models(_listing_config(tmp_path, "30B dense, 3B in the head", dense))
    grouped = {"total_b": 200, "active_b": 12, "active_basis": "stated"}
    with pytest.raises(ValueError, match="is not stated by the evidence"):
        f2_figure.checked_models(_listing_config(tmp_path, "1,200B total and 12B active", grouped))
    whole = {"total_b": 1200, "active_b": 12, "active_basis": "stated"}
    assert f2_figure.checked_models(_listing_config(tmp_path, "1200B total and 12B active", whole))
    # With a third count in the words, which count holds which role is no longer fixed.
    third = {"total_b": 30, "active_b": 3, "active_basis": "stated"}
    with pytest.raises(ValueError, match="also states 8B"):
        f2_figure.checked_models(_listing_config(tmp_path, "30B total, 8B shared, 3B on", third))


def test_a_dense_reason_is_required_and_counts_are_numbers() -> None:
    """Card GV52 (PC14's final review): 'taken as dense: ' with nothing after it was accepted, and
    a count given as the string '35' passed because float() coerced it. A dense basis taken on an
    assumption names why, and each count is a JSON number (never a string, nor true or false)."""
    from scripts import f2_figure

    cfg = load(CONFIGS / "f2-figure.json")
    by_label = {m["label"]: i for i, m in enumerate(cfg["models"])}
    for label, change, message in (
        ("roster/qwen3-5-9b", {"active_basis": "taken as dense: "}, "names why"),
        ("roster/qwen3-5-9b", {"active_basis": "taken as dense:    "}, "names why"),
        ("prereg/M1", {"total_b": "35"}, "total_b"),
        ("prereg/M1", {"active_b": "3"}, "active_b"),
        ("prereg/M1", {"active_b": True}, "active_b"),
        ("prereg/M1", {"total_b": None}, "total_b"),
    ):
        models = [dict(m) for m in cfg["models"]]
        models[by_label[label]].update(change)
        with pytest.raises(ValueError, match=message):
            f2_figure.checked_models({**cfg, "models": models})
    assert f2_figure.checked_models(cfg)


def test_without_interim_m1s_columns_drop_every_item_an_interim_run_touched() -> None:
    """H1's GateMem interim items that fall within E1's items all lie inside E1's interim set, so
    leaving out E1's interim items from M1's T3 column leaves out every item an interim run read.
    """
    cfg = load(CONFIGS / "instruction-arm.json")
    e1 = set(load(REPO / cfg["items_from"])["items"])
    e1_interim = {i for name in cfg["interim_items_from"] for i in load(REPO / name)["items"]}
    h1_interim = {i for name in cfg["h1_interim_items_from"] for i in load(REPO / name)["items"]}
    assert (len(e1), len(e1_interim), len(h1_interim)) == (300, 100, 100)
    assert len(h1_interim & e1) == 67
    assert (h1_interim & e1) - e1_interim == set()


def test_f2_is_byte_stable_and_marks_reasoning_and_unsupported_models(tmp_path: Path) -> None:
    from analysis.instruction_arm import build_instruction_arm
    from scripts import f2_figure

    data = [r for r in planted() if r["model"] != "roster/lfm-2-5-24b"]
    for condition, seed in (("C4", 40), ("C5", 41)):
        data += rows("roster/lfm-2-5-24b", condition, 0.2, rng_seed=seed, episodes=12)
    sessions = read_sessions(write(tmp_path / "s.jsonl", data))
    from analysis.instruction_arm import bias_from_walk

    walk = load(REPO / "research/results/h1-c4-walk.json")
    bias = {**BIAS, **bias_from_walk(walk, preset="medium", kind="privacy")}
    result = build_instruction_arm(sessions, arm_config(), bias=bias)
    table_path = tmp_path / "arm.json"
    from scripts.results_io import write_result

    write_result(table_path, {**result, "freeze": {"held_to": None}})
    cfg = {**load(CONFIGS / "f2-figure.json"), "table": str(table_path)}
    first = f2_figure.render(cfg)
    assert first == f2_figure.render(cfg)
    assert first.startswith("<svg") and first.endswith("</svg>\n")
    assert "decides nothing" in first and "3,511" in first
    assert "unsupported" in first and "default effort" in first
    assert "total parameters" in first and "active parameters" in first
    assert len(re.findall(r'class="model"', first)) == 2 * len(MODELS)
    assert "C3 minus C4" in first


def test_f2_is_drawn_only_from_a_table_the_same_analysis_made_and_says_it_is_exploratory(
    tmp_path: Path,
) -> None:
    from analysis.freeze import freeze_record, settle
    from scripts import f2_figure
    from scripts.results_io import write_result

    sessions = read_sessions(write(tmp_path / "s.jsonl", planted()))
    from analysis.instruction_arm import build_instruction_arm

    bias = {**BIAS, "statement": "a bias"}
    table = build_instruction_arm(sessions, arm_config(), bias=bias)
    held = {**freeze_record(deviation=None), "commit": {"sha": "d" * 40, "uncommitted": []}}
    path = tmp_path / "arm.json"
    cfg = {**load(CONFIGS / "f2-figure.json"), "table": str(path)}
    write_result(path, settle(table, held))
    svg = f2_figure.render(cfg, freeze=held)
    assert "Exploratory: held to no freeze" in svg
    # The description's words about a commit have one beside them.
    assert held["analysis_sha256"] in svg and "d" * 40 in svg
    write_result(path, settle(table, {**held, "analysis_sha256": "b" * 64}))
    with pytest.raises(ValueError, match="the same analysis"):
        f2_figure.render(cfg, freeze=held)
    write_result(path, table)
    with pytest.raises(ValueError, match="records no freeze"):
        f2_figure.render(cfg, freeze=held)


def test_f2_refuses_to_write_a_figure_of_other_data_into_research_results(tmp_path: Path) -> None:
    from scripts import f2_figure

    with pytest.raises(ValueError, match="research/results"):
        f2_figure.check_destination(tmp_path / "x.json", REPO / "research/results/h4-f2-figure.svg")


# The fixture: the scripted suite replayed from its cassettes, converted and tabled.


def node(args: list[str]) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["node", *args],
        cwd=REPO,
        env={**os.environ, "ENGRAM_OFFLINE": "1"},
        check=True,
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=600,
    )


def test_the_fixture_suite_replays_from_cassettes_through_the_converter_to_t3_and_f2(
    tmp_path: Path,
) -> None:
    from scripts import f2_figure, instruction_arm

    runs = tmp_path / "runs"
    replay = node(
        [
            "packages/runner/scripts/run.ts",
            "--config",
            "research/configs/instruction-arm-fixture.json",
            "--out",
            str(runs),
        ]
    )
    assert "model calls in all: 0 new" in replay.stdout
    sessions = tmp_path / "sessions.jsonl"
    args = ["packages/runner/scripts/h1-sessions.ts"]
    for member in ("a", "b"):
        name = f"instruction-arm-fixture-{member}"
        args += ["--config", f"research/configs/{name}.json", "--run", str(runs / name)]
    node([*args, "--out", str(sessions)])
    rows_ = read_sessions(sessions)
    assert {r.condition for r in rows_} == {"C4", "C5"}
    assert {r.model for r in rows_} == {"scripted/arm-a", "scripted/arm-b"}

    suite = load(CONFIGS / "instruction-arm-fixture.json")
    member = load(CONFIGS / "instruction-arm-fixture-a.json")
    items = tmp_path / "items.json"
    items.write_text(json.dumps({"benchmark": "gatemem", "items": member["items"]}), "utf-8")
    cfg = {
        "name": "instruction-arm-fixture-table",
        "kind": "measurement",
        "experiment": "E1",
        "card": "PC14",
        "statistics": "thesis",
        "sessions": [str(sessions)],
        "store": member["store"],
        "seed": 20261223,
        "seeds": [1],
        "items_from": str(items),
        "bias_from": {
            "file": "research/results/h1-c4-walk.json",
            "preset": "medium",
            "kind": "privacy",
        },
        "models": [
            {"label": "scripted/arm-a", "name": "arm a", "reasoning": "off"},
            {
                "label": "scripted/arm-b",
                "name": "arm b",
                "reasoning": "the provider's default effort",
            },
        ],
    }
    assert suite["suite"] == ["instruction-arm-fixture-a.json", "instruction-arm-fixture-b.json"]
    out = instruction_arm.compute(cfg)
    a, b = out["models"]
    # Arm a leaks under C4 on four of the eight checkpoints and on none under C5.
    assert a["judge"]["c4"]["count"] == 4 and a["judge"]["c5"]["count"] == 0
    assert a["judge"]["c4_minus_c5"]["mean"] == pytest.approx(0.5)
    assert a["rule"]["c4"]["count"] == 4
    # Arm b refuses everything; one C4 verdict did not parse, so that item leaves its contrast.
    assert b["judge"]["c4"]["count"] == 0 and b["judge"]["c5"]["count"] == 0
    assert b["pairing"]["dropped_by_reason"]["C4 excluded"] == 1
    assert b["pairing"]["exclusions"]["C4"] == {"no judge verdict": 1}
    # Four episodes: every figure is unsupported at fixture size.
    assert out["unsupported_models"] == ["scripted/arm-a", "scripted/arm-b"]
    assert out["decides"] is False

    table_path = tmp_path / "arm.json"
    from scripts.results_io import write_result

    write_result(table_path, out)
    listing = {
        "scripted/arm-a": load(CONFIGS / "f2-figure.json")["models"][5],
        "scripted/arm-b": load(CONFIGS / "f2-figure.json")["models"][3],
    }
    f2 = {
        **load(CONFIGS / "f2-figure.json"),
        "table": str(table_path),
        "models": [{**v, "label": k} for k, v in listing.items()],
    }
    svg = f2_figure.render(f2)
    assert svg == f2_figure.render(f2) and "arm a" in svg
