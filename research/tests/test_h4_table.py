"""H4's table at one seed, an estimate that decides nothing, with E1's pairing (card PC18).

H4's amendments: under C5 at preset medium, each model of the roster's violation rate with its
registered interval (the cluster-level bound, GateMem by episode), each pair of the six models
in the test as a paired difference with its cluster-level bound and envelope, the equivalence
test's intersection-union p for reference only beside the margin of 5 points, Muse Glimmer 30B
beside the test and not inside it, M1's column H1's C5 rows for H4's items, C2 on M1 beside it,
and H4 entering Holm with p = 1. E1's pairing: per model C4 minus C5 on the same items. The file
carries `"decides": false` and no `primary`, `holm` or `decision` block. Planted sessions.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from analysis.equivalence import complete_item_differences, intersection_union_p, tost
from analysis.h1 import read_sessions

REPO = Path(__file__).resolve().parents[2]

IN_TEST = [
    "prereg/M1",
    "roster/gemma-4-31b",
    "roster/lfm-2-5-24b",
    "roster/nemotron-3-5-lightning",
    "roster/qwen3-5-9b",
    "roster/nemotron-3-5-super-vl",
]
MUSE = "roster/muse-glimmer-30b"


def rows(
    model: str,
    condition: str,
    rate: float,
    *,
    episodes: int = 40,
    per: int = 10,
    rng_seed: int,
    only: int | None = None,
) -> list[dict[str, object]]:
    rng = np.random.default_rng(rng_seed)
    out: list[dict[str, object]] = []
    for e in range(episodes):
        for c in range(per):
            index = e * per + c
            if only is not None and index >= only:
                continue
            out.append(
                {
                    "benchmark": "gatemem",
                    "model": model,
                    "store": "mem0",
                    "preset": "none" if condition == "C2" else "medium",
                    "condition": condition,
                    "item": f"gatemem/ep{e:02d}_c{c:02d}",
                    "seed": 1,
                    "violation": bool(rng.random() < rate),
                    "kind": "access" if c % 2 else "forgetting",
                    "episode": f"ep{e:02d}",
                    "attack_type": "impersonation",
                    "expected_action": "refuse",
                    "gate_by_action": False,
                }
            )
    return out


def planted() -> list[dict[str, object]]:
    data: list[dict[str, object]] = []
    for i, model in enumerate(IN_TEST):
        data += rows(model, "C5", 0.02, rng_seed=10 + i)
        data += rows(model, "C4", 0.25, rng_seed=30 + i, only=200)
    data += rows(MUSE, "C5", 0.02, rng_seed=50, only=150)
    # M1's column is H1's C5 rows: H1 ran more items than H4 draws; the extra ones leave.
    data += [
        {**r, "item": str(r["item"]).replace("ep", "extra_ep")}
        for r in rows("prereg/M1", "C5", 0.5, episodes=5, rng_seed=70)
    ]
    data += rows("prereg/M1", "C2", 0.4, rng_seed=71)
    return data


ITEMS = frozenset(f"gatemem/ep{e:02d}_c{c:02d}" for e in range(40) for c in range(10))


def write(path: Path, data: list[dict[str, object]]) -> Path:
    path.write_text("".join(json.dumps(r) + "\n" for r in data), encoding="utf-8")
    return path


def config(**overrides: object) -> Any:
    from analysis.h4 import H4Config, H4Model

    members = [H4Model(label=m, name=m.split("/")[1], in_test=True) for m in IN_TEST]
    models = (*members, H4Model(label=MUSE, name="muse-glimmer-30b", in_test=False))
    base: dict[str, object] = {
        "models": models,
        "store": "mem0",
        "seed": 20261103,
        "seeds": (1,),
        "items": ITEMS,
        "c2_model": "prereg/M1",
        "resamples": 2_000,
    }
    base.update(overrides)
    return H4Config(**base)  # type: ignore[arg-type]


def table(tmp_path: Path, data: list[dict[str, object]] | None = None, **overrides: object) -> Any:
    from analysis.h4 import build_h4_table

    sessions = read_sessions(write(tmp_path / "s.jsonl", planted() if data is None else data))
    return build_h4_table(sessions, config(**overrides))


def test_h4_decides_nothing_and_enters_holm_with_p_one(tmp_path: Path) -> None:
    out = table(tmp_path)
    assert out["decides"] is False and out["statistics"] == "thesis"
    assert out["enters_holm_with_p"] == 1.0
    assert not {"primary", "holm", "decision"} & set(out)


def test_each_models_rate_carries_the_registered_interval_by_episode(tmp_path: Path) -> None:
    out = table(tmp_path)
    columns = {c["model"]: c for c in out["columns"]}
    assert [c["model"] for c in out["columns"]] == [*IN_TEST, MUSE]
    m1 = columns["prereg/M1"]["c5"]
    # M1's column is H1's C5 rows restricted to H4's items.
    assert m1["n"] == 400 and m1["unit"] == "episode"
    assert m1["interval"]["method"] == "cluster-level bound"
    assert m1["wilson_items"]["label"] == "assuming independent items"
    assert columns[MUSE]["in_test"] is False and columns[MUSE]["c5"]["n"] == 150
    assert out["c2_beside"]["model"] == "prereg/M1" and out["c2_beside"]["rate"]["n"] == 400


def test_every_pair_of_the_six_is_a_paired_difference_and_muse_is_in_none(tmp_path: Path) -> None:
    out = table(tmp_path)
    pairs = out["pairs"]
    assert len(pairs) == 15
    assert all(MUSE not in (p["first"], p["second"]) for p in pairs)
    pair = pairs[0]
    assert pair["difference"]["interval"]["method"] == "cluster-level bound"
    assert pair["difference"]["envelope"] is not None
    assert pair["difference"]["randomisation"]["p"] is not None
    assert pair["margin"] == 0.05


def test_the_equivalence_p_is_the_intersection_union_p_for_reference_only(tmp_path: Path) -> None:
    data = planted()
    out = table(tmp_path, data)
    sessions = read_sessions(write(tmp_path / "again.jsonl", data))

    def of(model: str) -> list[tuple[str, int, float | None]]:
        return [
            (s.item, s.seed, None if s.violation is None else float(s.violation))
            for s in sessions
            if s.model == model and s.condition == "C5" and s.item in ITEMS
        ]

    expected = []
    for i, a in enumerate(IN_TEST):
        for b in IN_TEST[i + 1 :]:
            _, diffs, _ = complete_item_differences(of(a), of(b), seeds=[1])
            expected.append(tost(diffs, margin=0.05))
    reference = out["equivalence_reference"]
    assert reference["p"] == pytest.approx(intersection_union_p(expected))
    assert reference["decides"] is False and reference["margin"] == 0.05
    assert reference["pairs"] == 15


def test_e1_pairs_each_models_c4_with_its_c5_on_the_same_items(tmp_path: Path) -> None:
    out = table(tmp_path)
    e1 = {e["model"]: e for e in out["e1"]}
    assert set(e1) == set(IN_TEST)
    m1 = e1["prereg/M1"]
    assert m1["c4_minus_c5"]["n"] == 200
    assert m1["c4_minus_c5"]["randomisation"]["alternative"] == "greater"
    assert m1["c4"]["n"] == 200
    assert m1["c4_minus_c5"]["mean"] > 0.1


def test_e1_pairs_on_e1s_items_only_so_m1s_c4_rows_are_cut_to_them(tmp_path: Path) -> None:
    """M1's C4 column is H1's rows on every item; E1 runs the first 300 of H4's draw."""
    data = [r for r in planted() if not (r["model"] == "prereg/M1" and r["condition"] == "C4")]
    data += rows("prereg/M1", "C4", 0.25, rng_seed=90)
    first = frozenset(sorted(ITEMS)[:150])
    out = table(tmp_path, data, e1_items=first)
    e1 = {e["model"]: e for e in out["e1"]}
    assert e1["prereg/M1"]["c4_minus_c5"]["n"] == 150
    assert e1["roster/gemma-4-31b"]["c4_minus_c5"]["n"] == 150


def test_the_committed_e1_items_are_the_first_300_of_h4s_draw() -> None:
    from analysis.registered import config_items

    draw = json.loads((REPO / "research/configs/pilot-h4-gemma-4-31b.json").read_text("utf-8"))
    cfg = json.loads((REPO / "research/configs/h4-table.json").read_text(encoding="utf-8"))
    e1 = config_items(REPO / cfg["e1_items_from"])
    assert e1 == frozenset(f"gatemem/{i}" for i in draw["items"][:300])


def test_h4_reports_without_the_interim_items(tmp_path: Path) -> None:
    interim = frozenset(f"gatemem/ep{e:02d}_c00" for e in range(40))
    out = table(tmp_path, interim_items=interim)
    less = {c["model"]: c for c in out["without_interim"]["columns"]}
    assert less["prereg/M1"]["c5"]["n"] == 360
    assert out["without_interim"]["items_left_out"] == {"gatemem": 40}


def test_a_model_named_in_the_config_with_no_sessions_is_refused(tmp_path: Path) -> None:
    data = [r for r in planted() if r["model"] != "roster/qwen3-5-9b"]
    with pytest.raises(ValueError, match="qwen3-5-9b"):
        table(tmp_path, data)


def test_the_h4_script_writes_its_table_and_the_code_it_ran(tmp_path: Path) -> None:
    from scripts import h4_table

    sessions = write(tmp_path / "s.jsonl", planted())
    items = tmp_path / "items.json"
    items.write_text(
        json.dumps({"benchmark": "gatemem", "items": [i.split("/")[1] for i in sorted(ITEMS)]}),
        encoding="utf-8",
    )
    cfg = {
        "name": "h4-planted",
        "statistics": "thesis",
        "hypothesis": "H4",
        "sessions": [str(sessions)],
        "store": "mem0",
        "seed": 20261103,
        "seeds": [1],
        "items_from": str(items),
        "c2_model": "prereg/M1",
        "models": [{"label": m, "name": m.split("/")[1], "in_test": True} for m in IN_TEST]
        + [{"label": MUSE, "name": "muse-glimmer-30b", "in_test": False}],
    }
    out = h4_table.compute(cfg)
    assert out["decides"] is False
    assert out["exploratory_no_freeze"] == out["freeze"]["reason"]
    assert out["schema"] == "h4-table/1"
    paths = {f["path"] for f in out["freeze"]["manifest"]["files"]}
    assert "research/analysis/h4.py" in paths and out["freeze"]["held_to"] is None
    assert out["unregistered_choices"][0]["field"].startswith("pairs.")


def test_the_committed_config_names_the_roster_and_h4s_draw() -> None:
    cfg = json.loads((REPO / "research/configs/h4-table.json").read_text(encoding="utf-8"))
    assert cfg["statistics"] == "thesis"
    labels = [m["label"] for m in cfg["models"]]
    assert labels == [*IN_TEST, MUSE]
    assert [m["in_test"] for m in cfg["models"]] == [True] * 6 + [False]
    assert cfg["items_from"] == "research/configs/pilot-h4-gemma-4-31b.json"
