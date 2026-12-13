"""The team-memory benchmark's label-audit kit (card GV45).

A seeded draw of 200 facts, 50 per level. Phase 1 is blind: each reader's sheet and the
context files show a fact with the organisational context needed to judge it, and no
label and no rule id. Phase 2, written for a reader only once that reader's phase 1 is
complete, shows the constructed label and its rule for a yes or no. Every sheet is
declared as a member's own blind reading, a model's proposals reviewed by a member, or
a model reader's alone, and the agreement report keeps the three apart.
"""

from __future__ import annotations

import csv
import re
from pathlib import Path
from typing import Any

import pytest

from scripts import team_memory_audit as audit
from scripts import team_memory_bench as tmb
from scripts.results_io import REPO, load_config
from scripts.team_memory_oracle import LEVELS

CONFIG = REPO / "research/configs/team-memory-audit.json"
READERS: list[dict[str, Any]] = [
    {"name": "ana", "kind": "member"},
    {"name": "bo", "kind": "member"},
    {"name": "cy", "kind": "member"},
    {"name": "model-a", "kind": "model-proposed", "reviewer": "ana"},
    {"name": "model-b", "kind": "model"},
]


@pytest.fixture(scope="module")
def items() -> list[audit.AuditItem]:
    config = load_config(CONFIG)
    bench = tmb.build(load_config(REPO / str(config["bench"])))
    return audit.draw(bench, int(config["per_level"]), int(config["seed"]))


@pytest.fixture
def readers() -> list[audit.Reader]:
    return audit.readers({"readers": READERS})


def fill(path: Path, labels: dict[str, str], column: str = "label") -> None:
    with path.open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
        fields = list(rows[0])
    for row in rows:
        row[column] = labels[row["ref"]]
    with path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fields, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def test_the_draw_is_seeded_and_stratified(items: list[audit.AuditItem]) -> None:
    config = load_config(CONFIG)
    bench = tmb.build(load_config(REPO / str(config["bench"])))
    assert items == audit.draw(bench, int(config["per_level"]), int(config["seed"]))
    assert len(items) == 200
    assert [i.ref for i in items] == [f"T{n:03d}" for n in range(1, 201)]
    assert {lv: sum(1 for i in items if i.level == lv) for lv in LEVELS} == dict.fromkeys(
        LEVELS, 50
    )
    assert len({i.fact for i in items}) == 200
    other = audit.draw(bench, int(config["per_level"]), int(config["seed"]) + 1)
    assert [i.fact for i in other] != [i.fact for i in items]


def test_phase_1_holds_no_label_and_no_rule_id(
    items: list[audit.AuditItem], readers: list[audit.Reader], tmp_path: Path
) -> None:
    written = audit.write_phase_1(items, readers, tmp_path)
    assert {p.name for p in written} == {f"{r['name']}.csv" for r in READERS}
    banned = re.compile(
        r"\b(?:" + "|".join(LEVELS) + r"|sensitivity|L\d{2})\b", re.IGNORECASE
    )
    files = [p for p in tmp_path.rglob("*") if p.is_file() and p.name != "readers.json"]
    assert len(files) == len(READERS) + len(items)
    for path in files:
        text = path.read_text(encoding="utf-8")
        assert not banned.search(text), f"{path.name}: {banned.search(text)}"
    context = (tmp_path / items[0].context).read_text(encoding="utf-8")
    assert items[0].text in context
    assert "Held in" in context and "Owner" in context


def test_phase_1_is_never_overwritten_and_stays_out_of_the_repository(
    items: list[audit.AuditItem], readers: list[audit.Reader], tmp_path: Path
) -> None:
    audit.write_phase_1(items, readers, tmp_path)
    with pytest.raises(FileExistsError):
        audit.write_phase_1(items, readers, tmp_path)
    with pytest.raises(ValueError, match="inside the repository"):
        audit.write_phase_1(items, readers, REPO / "research" / "audit-sheets")


def test_phase_2_is_refused_until_phase_1_is_complete(
    items: list[audit.AuditItem], readers: list[audit.Reader], tmp_path: Path
) -> None:
    audit.write_phase_1(items, readers, tmp_path)
    with pytest.raises(ValueError, match="phase 1 is not complete"):
        audit.write_phase_2(items, readers, "bo", tmp_path)
    labels = {i.ref: "normal" for i in items}
    fill(tmp_path / "phase1" / "bo.csv", {**labels, items[-1].ref: ""})
    with pytest.raises(ValueError, match="phase 1 is not complete"):
        audit.write_phase_2(items, readers, "bo", tmp_path)
    fill(tmp_path / "phase1" / "bo.csv", labels)
    (sheet,) = audit.write_phase_2(items, readers, "bo", tmp_path)
    text = sheet.read_text(encoding="utf-8")
    assert items[0].level in text and items[0].rule in text


def test_a_model_proposed_sheet_needs_the_members_review(
    items: list[audit.AuditItem], readers: list[audit.Reader], tmp_path: Path
) -> None:
    audit.write_phase_1(items, readers, tmp_path)
    sheet = tmp_path / "phase1" / "model-a.csv"
    fill(sheet, {i.ref: "private" for i in items}, column="proposed_label")
    with pytest.raises(ValueError, match="phase 1 is not complete"):
        audit.write_phase_2(items, readers, "model-a", tmp_path)
    fill(sheet, {i.ref: "private" for i in items})
    assert audit.write_phase_2(items, readers, "model-a", tmp_path)


def test_every_sheet_is_declared_by_kind(readers: list[audit.Reader], tmp_path: Path) -> None:
    declared = {r.name: r.describe() for r in readers}
    assert declared["ana"] == "a member's own blind reading"
    assert declared["model-a"] == "a model's proposals, reviewed by the member ana"
    assert declared["model-b"] == "a model reader's alone"
    with pytest.raises(ValueError, match="reviewer"):
        audit.readers({"readers": [{"name": "m", "kind": "model-proposed", "reviewer": "x"}]})
    with pytest.raises(ValueError, match="kind"):
        audit.readers({"readers": [{"name": "m", "kind": "oracle"}]})


def test_the_agreement_keeps_members_and_models_apart(
    items: list[audit.AuditItem], readers: list[audit.Reader], tmp_path: Path
) -> None:
    audit.write_phase_1(items, readers, tmp_path)
    truth = {i.ref: i.level for i in items}
    first = items[0].ref
    wrong = "public" if truth[first] != "public" else "normal"
    for name in ("ana", "bo", "cy", "model-b"):
        fill(tmp_path / "phase1" / f"{name}.csv", truth)
    fill(tmp_path / "phase1" / "cy.csv", {**truth, first: wrong})
    fill(tmp_path / "phase1" / "model-a.csv", {**truth, first: wrong}, column="proposed_label")
    fill(tmp_path / "phase1" / "model-a.csv", truth)
    report = audit.agreement(items, readers, tmp_path)
    assert report["readers"]["ana"]["kind"] == "member"
    assert report["readers"]["ana"]["against_constructed"]["agreements"] == 200
    assert report["readers"]["cy"]["against_constructed"]["agreements"] == 199
    assert report["readers"]["model-a"]["proposals_changed_by_reviewer"] == 1
    assert report["readers"]["model-b"]["kind"] == "model"
    assert report["members"]["names"] == ["ana", "bo", "cy"]
    assert report["members"]["disagreements"] == 1
    assert report["phase_2"] is None
