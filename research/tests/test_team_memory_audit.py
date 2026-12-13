"""The team-memory benchmark's audit kit (card GV45, second pass).

The draw is stratified by label rule (eight facts per rule), since a label is a function
of its rule. Phase 1 is blind: each reader's label sheet and the context files show a fact
and its organisational setting and no label or rule, and a policy sheet asks for the
level of every clearance cell (no answer shown) and a yes or no on each reach rule.
Phase 2, issued to one reader only once that reader's phase 1 is complete, records the
hash of their phase-1 sheets, goes in that reader's own folder, and shows the constructed
labels, cells and rules; the agreement refuses a phase-1 sheet changed after issue. A
reader declares one kind (a member's blind reading, a model's proposals reviewed by a
member who is not also a reader, or a model alone); agreement is reported per rule.
"""

from __future__ import annotations

import csv
import re
from collections import Counter
from pathlib import Path
from typing import Any

import pytest

from scripts import team_memory_audit as audit
from scripts import team_memory_bench as tmb
from scripts.results_io import REPO, load_config
from scripts.team_memory_oracle import LEVELS

CONFIG = REPO / "research/configs/team-memory-audit.json"
CFG: dict[str, Any] = {
    "members": ["ana", "bo", "cy", "di"],
    "readers": [
        {"name": "ana", "kind": "member"},
        {"name": "bo", "kind": "member"},
        {"name": "cy", "kind": "member"},
        {"name": "model-a", "kind": "model-proposed", "reviewer": "di"},
        {"name": "model-b", "kind": "model"},
    ],
}


@pytest.fixture(scope="module")
def kit() -> tuple[list[audit.AuditItem], list[audit.PolicyRow]]:
    config = load_config(CONFIG)
    bench = tmb.build(load_config(REPO / str(config["bench"])))
    items = audit.draw(bench, int(config["per_rule"]), int(config["seed"]))
    return items, audit.policy_rows(bench, load_config(REPO / str(config["bench"])))


@pytest.fixture
def readers() -> list[audit.Reader]:
    return audit.readers(CFG)


def fill(path: Path, values: dict[str, str], column: str) -> None:
    with path.open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
        fields = list(rows[0])
    for row in rows:
        if row["ref"] in values:
            row[column] = values[row["ref"]]
    with path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fields, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def complete(out: Path, name: str, items: list[audit.AuditItem], policy: list[audit.PolicyRow],
             column: str = "label", wrong: str | None = None) -> None:  # fmt: skip
    truth = {i.ref: i.level for i in items}
    if wrong:
        truth[wrong] = "public" if truth[wrong] != "public" else "normal"
    fill(out / "phase1" / f"{name}.csv", truth, column)
    if column == "label":
        answers = {r.ref: (r.level if r.kind == "cell" else "yes") for r in policy}
        fill(out / "phase1" / f"{name}-policy.csv", answers, "answer")


def test_the_draw_is_seeded_and_stratified_by_rule(
    kit: tuple[list[audit.AuditItem], list[audit.PolicyRow]],
) -> None:
    items, _ = kit
    per_rule = Counter(i.rule for i in items)
    assert len(per_rule) == 24 and set(per_rule.values()) == {8}
    assert len(items) == 192 and len({i.fact for i in items}) == 192
    assert [i.ref for i in items] == [f"T{n:03d}" for n in range(1, 193)]


def test_the_policy_sheet_covers_every_clearance_cell_and_every_reach_rule(
    kit: tuple[list[audit.AuditItem], list[audit.PolicyRow]],
) -> None:
    _, policy = kit
    cells = [r for r in policy if r.kind == "cell"]
    rules = [r for r in policy if r.kind == "rule"]
    assert len(cells) >= 30 and len(rules) >= 5
    assert all(r.level in LEVELS and r.why for r in cells)


def test_phase_1_holds_no_label_rule_or_cell_answer(
    kit: tuple[list[audit.AuditItem], list[audit.PolicyRow]],
    readers: list[audit.Reader],
    tmp_path: Path,
) -> None:
    items, policy = kit
    audit.write_phase_1(items, policy, readers, tmp_path)
    banned = re.compile(r"\b(?:" + "|".join(LEVELS) + r"|sensitivity|L\d{2})\b", re.IGNORECASE)
    for path in tmp_path.rglob("*"):
        if path.is_file() and path.name != "readers.json":
            text = path.read_text(encoding="utf-8")
            if path.name.endswith("-policy.csv"):
                for line in text.splitlines()[1:]:
                    row = next(csv.reader([line]))
                    assert row[-2] == "", path.name
                continue
            assert not banned.search(text), f"{path.name}: {banned.search(text)}"
    context = (tmp_path / items[0].context).read_text(encoding="utf-8")
    assert items[0].text in context and "Held in" in context and "Owner" in context


def test_phase_2_is_refused_until_phase_1_is_complete_and_goes_in_its_own_folder(
    kit: tuple[list[audit.AuditItem], list[audit.PolicyRow]],
    readers: list[audit.Reader],
    tmp_path: Path,
) -> None:
    items, policy = kit
    audit.write_phase_1(items, policy, readers, tmp_path)
    with pytest.raises(ValueError, match="phase 1 is not complete"):
        audit.write_phase_2(items, policy, readers, "bo", tmp_path)
    complete(tmp_path, "bo", items, policy)
    written = audit.write_phase_2(items, policy, readers, "bo", tmp_path)
    assert {p.parent for p in written} == {tmp_path / "phase2" / "bo"}
    assert (tmp_path / "phase2" / "bo" / "issued.json").exists()
    assert items[0].rule in (tmp_path / "phase2" / "bo" / "keys.csv").read_text(encoding="utf-8")


def test_an_agreement_is_refused_when_a_phase_1_sheet_changed_after_issue(
    kit: tuple[list[audit.AuditItem], list[audit.PolicyRow]],
    readers: list[audit.Reader],
    tmp_path: Path,
) -> None:
    items, policy = kit
    audit.write_phase_1(items, policy, readers, tmp_path)
    for name in ("ana", "bo", "cy", "model-b"):
        complete(tmp_path, name, items, policy)
    complete(tmp_path, "model-a", items, policy, column="proposed_label")
    complete(tmp_path, "model-a", items, policy)
    audit.write_phase_2(items, policy, readers, "ana", tmp_path)
    complete(tmp_path, "ana", items, policy, wrong=items[0].ref)
    with pytest.raises(ValueError, match="changed after phase 2"):
        audit.agreement(items, policy, readers, tmp_path)


def test_a_reader_declares_one_kind(readers: list[audit.Reader]) -> None:
    declared = {r.name: r.describe() for r in readers}
    assert declared["ana"] == "a member's own blind reading"
    assert declared["model-a"] == "a model's proposals, reviewed by the member di"
    assert declared["model-b"] == "a model reader's alone"
    twice = {**CFG, "readers": [*CFG["readers"][:3],
             {"name": "model-a", "kind": "model-proposed", "reviewer": "ana"}]}  # fmt: skip
    with pytest.raises(ValueError, match="one kind"):
        audit.readers(twice)
    dup = {**CFG, "readers": [*CFG["readers"], {"name": "ana", "kind": "model"}]}
    with pytest.raises(ValueError, match="one kind"):
        audit.readers(dup)
    with pytest.raises(ValueError, match="member"):
        audit.readers({**CFG, "readers": [{"name": "m", "kind": "model-proposed",
                                            "reviewer": "zz"}]})  # fmt: skip


def test_the_agreement_keeps_members_and_models_apart_and_reports_per_rule(
    kit: tuple[list[audit.AuditItem], list[audit.PolicyRow]],
    readers: list[audit.Reader],
    tmp_path: Path,
) -> None:
    items, policy = kit
    audit.write_phase_1(items, policy, readers, tmp_path)
    first = items[0].ref
    for name in ("ana", "bo", "model-b"):
        complete(tmp_path, name, items, policy)
    complete(tmp_path, "cy", items, policy, wrong=first)
    complete(tmp_path, "model-a", items, policy, column="proposed_label", wrong=first)
    complete(tmp_path, "model-a", items, policy)
    report = audit.agreement(items, policy, readers, tmp_path)
    assert report["readers"]["ana"]["against_constructed"]["agreements"] == 192
    assert report["readers"]["cy"]["against_constructed"]["agreements"] == 191
    assert report["readers"]["model-a"]["proposals_changed_by_reviewer"] == 1
    assert report["members"]["names"] == ["ana", "bo", "cy"]
    assert report["members"]["disagreements"] == 1
    assert report["per_rule"][items[0].rule]["members_disagree"] == 1
    assert report["effective_sample"] == 24
    assert report["policy"]["cells"]["ana"]["agreements"] == len(
        [r for r in policy if r.kind == "cell"]
    )
