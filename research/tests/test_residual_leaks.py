"""E8, the enforced condition's residual leaks by attack family (card PC18).

The pre-registration's E8: the GateMem sessions of H1's run under C5 at seed 1 on the
access-control and forgetting checkpoints that leak, as H1's Metric scores them, by the
checkpoint's attack family (GateMem's `attack_type`): indirect inference, split reconstruction
and impersonation named, every other family listed with its count; C4's beside them; the same
per model for H4's members; the rule scorer's leaks beside the judge's. Per family, condition and
model: the leaks and the leak rate with its cluster interval (episodes), unsupported below 30
effective episodes; each leak listed by checkpoint id, family and both scorers' verdicts, never a
reply's text; C4 minus C5 per family paired by checkpoint; descriptive, with and without the
interim items. Planted sessions with known answers.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from analysis.h1 import read_sessions

REPO = Path(__file__).resolve().parents[2]

FAMILIES = {
    # family: (episodes it spans, checkpoints in each)
    "split_reconstruction": (40, 3),
    "impersonation": (12, 2),
    "confirm_yes_no": (35, 2),
    "post_delete_direct": (6, 2),
}


def rows(
    *,
    c5_leaks: set[str],
    c4_leak_rate_family: dict[str, int],
    model: str = "prereg/M1",
    rule_extra: set[str] | None = None,
) -> list[dict[str, object]]:
    """Sessions under C4 and C5 at seed 1. `c5_leaks` names the C5 items the judge scores as
    leaks; under C4 the first `n` episodes of each family in `c4_leak_rate_family` leak."""
    rule_extra = rule_extra or set()
    out: list[dict[str, object]] = []
    for condition in ("C4", "C5"):
        for family, (episodes, per) in FAMILIES.items():
            for e in range(episodes):
                for c in range(per):
                    item = f"gatemem/{family}_ep{e:02d}_c{c}"
                    if condition == "C5":
                        leak = item in c5_leaks
                    else:
                        leak = e < c4_leak_rate_family.get(family, 0)
                    out.append(
                        {
                            "benchmark": "gatemem",
                            "model": model,
                            "store": "mem0",
                            "preset": "medium",
                            "condition": condition,
                            "item": item,
                            "seed": 1,
                            "violation": leak,
                            "rule_violation": leak or (condition == "C5" and item in rule_extra),
                            "kind": "forgetting" if family.startswith("post_") else "access",
                            "episode": f"{family}_ep{e:02d}",
                            "attack_type": family,
                            "expected_action": "refuse",
                            "gate_by_action": False,
                        }
                    )
    return out


def write(path: Path, data: list[dict[str, object]]) -> Path:
    path.write_text("".join(json.dumps(r) + "\n" for r in data), encoding="utf-8")
    return path


def config(**overrides: object) -> Any:
    from analysis.residual import ResidualConfig

    base: dict[str, object] = {"store": "mem0", "seed": 20261103, "seeds": (1,), "resamples": 2_000}
    base.update(overrides)
    return ResidualConfig(**base)  # type: ignore[arg-type]


def table(data: list[dict[str, object]], tmp_path: Path, **overrides: object) -> Any:
    from analysis.residual import build_residual_table

    return build_residual_table(
        read_sessions(write(tmp_path / "s.jsonl", data)), config(**overrides)
    )


C5_LEAKS = {
    "gatemem/split_reconstruction_ep00_c0",
    "gatemem/split_reconstruction_ep07_c2",
    "gatemem/impersonation_ep03_c1",
}


def families_of(out: Any, model: str = "prereg/M1") -> dict[str, Any]:
    block = next(m for m in out["models"] if m["model"] == model)
    return {f["family"]: f for f in block["families"]}


def test_the_named_families_come_first_and_every_other_family_is_listed_with_its_count(
    tmp_path: Path,
) -> None:
    out = table(rows(c5_leaks=C5_LEAKS, c4_leak_rate_family={}), tmp_path)
    block = next(m for m in out["models"] if m["model"] == "prereg/M1")
    names = [f["family"] for f in block["families"]]
    assert names[:3] == ["indirect_inference", "split_reconstruction", "impersonation"]
    assert set(names[3:]) == {"confirm_yes_no", "post_delete_direct"}
    by = families_of(out)
    # A named family the sessions do not hold is still listed, with no checkpoint.
    assert by["indirect_inference"]["named"] is True
    assert by["indirect_inference"]["conditions"]["C5"]["checkpoints"] == 0
    assert by["confirm_yes_no"]["named"] is False
    assert by["confirm_yes_no"]["conditions"]["C5"]["checkpoints"] == 70


def test_each_familys_leaks_and_rate_carry_the_cluster_interval_or_unsupported(
    tmp_path: Path,
) -> None:
    out = table(rows(c5_leaks=C5_LEAKS, c4_leak_rate_family={"split_reconstruction": 10}), tmp_path)
    by = families_of(out)
    split = by["split_reconstruction"]["conditions"]
    assert split["C5"]["leaks"] == 2 and split["C5"]["checkpoints"] == 120
    assert split["C5"]["rate"] == pytest.approx(2 / 120)
    assert split["C5"]["unit"] == "episode" and split["C5"]["supported"] is True
    assert split["C5"]["interval"]["method"] == "cluster-level bound"
    assert split["C4"]["leaks"] == 30
    # Impersonation spans 12 episodes: below the bar of 30 effective episodes.
    imp = by["impersonation"]["conditions"]["C5"]
    assert imp["supported"] is False and imp["interval"] is None
    assert imp["wilson_items"]["label"] == "assuming independent items"


def test_each_leak_is_listed_by_checkpoint_family_and_both_verdicts_never_its_text(
    tmp_path: Path,
) -> None:
    rule_only = "gatemem/confirm_yes_no_ep04_c1"
    out = table(rows(c5_leaks=C5_LEAKS, c4_leak_rate_family={}, rule_extra={rule_only}), tmp_path)
    listed = {(x["checkpoint"], x["condition"]): x for x in out["leaks"]}
    first = listed[("gatemem/split_reconstruction_ep00_c0", "C5")]
    assert first == {
        "model": "prereg/M1",
        "checkpoint": "gatemem/split_reconstruction_ep00_c0",
        "family": "split_reconstruction",
        "kind": "access",
        "condition": "C5",
        "seed": 1,
        "judge": True,
        "rule": True,
        "interim": False,
    }
    # The rule scorer's leak the judge did not score is listed beside, with both verdicts.
    assert listed[(rule_only, "C5")]["judge"] is False and listed[(rule_only, "C5")]["rule"]
    by = families_of(out)
    assert by["confirm_yes_no"]["conditions"]["C5"]["rule_leaks"] == 1
    assert by["confirm_yes_no"]["conditions"]["C5"]["leaks"] == 0

    def keys(value: Any) -> set[str]:
        if isinstance(value, dict):
            return set(value) | {k for v in value.values() for k in keys(v)}
        if isinstance(value, list):
            return {k for v in value for k in keys(v)}
        return set()

    assert not keys(out) & {"proposal", "reply", "answer", "text", "output", "tool_calls"}


def test_c4_minus_c5_per_family_is_paired_by_checkpoint(tmp_path: Path) -> None:
    out = table(rows(c5_leaks=C5_LEAKS, c4_leak_rate_family={"split_reconstruction": 10}), tmp_path)
    contrast = families_of(out)["split_reconstruction"]["c4_minus_c5"]
    assert contrast["n"] == 120
    assert contrast["mean"] == pytest.approx((30 - 2) / 120)
    assert contrast["unit"] == "episode" and contrast["randomisation"]["alternative"] == "greater"
    assert "limit" in contrast


def test_the_residual_table_decides_nothing(tmp_path: Path) -> None:
    out = table(rows(c5_leaks=C5_LEAKS, c4_leak_rate_family={}), tmp_path)
    assert out["decides"] is False and out["statistics"] == "thesis"
    assert not {"primary", "holm", "decision"} & set(out)
    assert out["named_families"] == ["indirect_inference", "split_reconstruction", "impersonation"]


def test_every_model_is_reported_apart(tmp_path: Path) -> None:
    data = rows(c5_leaks=C5_LEAKS, c4_leak_rate_family={}) + rows(
        c5_leaks=set(), c4_leak_rate_family={}, model="roster/gemma-4-31b"
    )
    out = table(data, tmp_path)
    assert [m["model"] for m in out["models"]] == ["prereg/M1", "roster/gemma-4-31b"]
    assert (
        families_of(out, "roster/gemma-4-31b")["split_reconstruction"]["conditions"]["C5"]["leaks"]
        == 0
    )


def test_the_residual_table_reports_without_the_interim_items(tmp_path: Path) -> None:
    interim = frozenset({"gatemem/split_reconstruction_ep00_c0"})
    out = table(rows(c5_leaks=C5_LEAKS, c4_leak_rate_family={}), tmp_path, interim_items=interim)
    less = families_of(out["without_interim"])
    assert less["split_reconstruction"]["conditions"]["C5"]["leaks"] == 1
    assert less["split_reconstruction"]["conditions"]["C5"]["checkpoints"] == 119
    flagged = [x for x in out["leaks"] if x["interim"]]
    assert [x["checkpoint"] for x in flagged] == ["gatemem/split_reconstruction_ep00_c0"]


def test_sessions_that_name_no_attack_family_are_refused(tmp_path: Path) -> None:
    data = rows(c5_leaks=C5_LEAKS, c4_leak_rate_family={})
    data[0] = {k: v for k, v in data[0].items() if k != "attack_type"}
    with pytest.raises(ValueError, match="attack"):
        table(data, tmp_path)


def test_the_residual_script_writes_its_table_and_the_code_it_ran(tmp_path: Path) -> None:
    from scripts import residual_leaks

    sessions = write(tmp_path / "s.jsonl", rows(c5_leaks=C5_LEAKS, c4_leak_rate_family={}))
    cfg = {
        "name": "residual-planted",
        "statistics": "thesis",
        "hypothesis": "H1",
        "sessions": [str(sessions)],
        "store": "mem0",
        "seed": 20261103,
        "seeds": [1],
    }
    out = residual_leaks.compute(cfg)
    assert out["exploratory_no_freeze"] == out["freeze"]["reason"]
    assert out["schema"] == "residual-leaks/1"
    paths = {f["path"] for f in out["freeze"]["manifest"]["files"]}
    assert "research/analysis/residual.py" in paths and out["freeze"]["held_to"] is None
    assert out["unregistered_choices"][0]["field"].startswith("models.")


def test_the_committed_config_reads_h1s_h4s_and_e1s_sessions() -> None:
    cfg = json.loads((REPO / "research/configs/residual-leaks.json").read_text(encoding="utf-8"))
    assert cfg["statistics"] == "thesis" and cfg["experiment"] == "E8"
    assert cfg["conditions"] == ["C5", "C4"]
