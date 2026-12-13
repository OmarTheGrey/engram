"""The team-memory benchmark's audit kit (card GV45, third pass).

The draw is stratified by label rule (eight facts per rule). Phase 1 is blind: label sheets,
context files and a policy sheet of every clearance cell and reach rule, no answers shown.
Phase 2, issued to one reader once their phase 1 is complete, goes in their own folder;
the record of issue, the sha256 of their phase-1 sheets, is kept in the kit's root, and an
agreement run refuses a reader whose keys exist without that record or whose phase-1
sheets changed after it. The config names three readers, as the label audit does, each
sheet's kind declared when it is written: a member's blind reading, a model's proposals
decided by that member, or a model reader's alone; one kind per reader.
"""

from __future__ import annotations

import csv
import json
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
        {"name": "di", "kind": "model-proposed"},
        {"name": "model-b", "kind": "model"},
    ],
}


@pytest.fixture(scope="module")
def kit() -> tuple[list[audit.AuditItem], list[audit.PolicyRow]]:
    config = load_config(CONFIG)
    bench_config = load_config(REPO / str(config["bench"]))
    bench = tmb.build(bench_config)
    items = audit.draw(bench, int(config["per_rule"]), int(config["seed"]))
    return items, audit.policy_rows(bench, bench_config)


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


def test_the_config_names_three_readers_as_the_label_audit_does() -> None:
    config = load_config(CONFIG)
    assert [r.name for r in audit.readers(config)] == ["omar", "mohamad", "shady"]
    assert int(config["reject_quorum"]) == 2


def test_the_draw_is_seeded_and_stratified_by_rule(
    kit: tuple[list[audit.AuditItem], list[audit.PolicyRow]],
) -> None:
    items, _ = kit
    per_rule = Counter(i.rule for i in items)
    assert len(per_rule) == 24 and set(per_rule.values()) == {8}
    assert len(items) == 192 and len({i.fact for i in items}) == 192


def test_the_policy_sheet_covers_every_clearance_cell_and_every_reach_rule(
    kit: tuple[list[audit.AuditItem], list[audit.PolicyRow]],
) -> None:
    _, policy = kit
    cells = [r for r in policy if r.kind == "cell"]
    assert len(cells) >= 20 and len([r for r in policy if r.kind == "rule"]) >= 5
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
                    assert next(csv.reader([line]))[-2] == "", path.name
                continue
            assert not banned.search(text), f"{path.name}: {banned.search(text)}"
    declared = json.loads((tmp_path / "readers.json").read_text(encoding="utf-8"))
    assert {r["name"]: r["kind"] for r in declared["readers"]}["di"] == "model-proposed"


def test_phase_2_goes_in_its_own_folder_and_its_record_in_the_root(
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
    record = json.loads((tmp_path / "issued.json").read_text(encoding="utf-8"))
    assert set(record) == {"bo"}
    assert not (tmp_path / "phase2" / "bo" / "issued.json").exists()


def _all_complete(out: Path, items: list[audit.AuditItem], policy: list[audit.PolicyRow]) -> None:
    for name in ("ana", "bo", "cy", "model-b"):
        complete(out, name, items, policy)
    complete(out, "di", items, policy, column="proposed_label")
    complete(out, "di", items, policy)


def test_an_agreement_is_refused_when_a_phase_1_sheet_changed_after_issue(
    kit: tuple[list[audit.AuditItem], list[audit.PolicyRow]],
    readers: list[audit.Reader],
    tmp_path: Path,
) -> None:
    items, policy = kit
    audit.write_phase_1(items, policy, readers, tmp_path)
    _all_complete(tmp_path, items, policy)
    audit.write_phase_2(items, policy, readers, "ana", tmp_path)
    complete(tmp_path, "ana", items, policy, wrong=items[0].ref)
    with pytest.raises(ValueError, match="changed after phase 2"):
        audit.agreement(items, policy, readers, tmp_path)


def test_an_agreement_is_refused_when_keys_exist_without_their_record_of_issue(
    kit: tuple[list[audit.AuditItem], list[audit.PolicyRow]],
    readers: list[audit.Reader],
    tmp_path: Path,
) -> None:
    items, policy = kit
    audit.write_phase_1(items, policy, readers, tmp_path)
    _all_complete(tmp_path, items, policy)
    audit.write_phase_2(items, policy, readers, "ana", tmp_path)
    (tmp_path / "issued.json").unlink()
    with pytest.raises(ValueError, match="no record of issue"):
        audit.agreement(items, policy, readers, tmp_path)


def test_an_agreement_checks_every_reader_named_in_the_record_of_issue(
    kit: tuple[list[audit.AuditItem], list[audit.PolicyRow]],
    readers: list[audit.Reader],
    tmp_path: Path,
) -> None:
    """Finding 6: deleting the keys after reading them does not lift the check."""
    items, policy = kit
    audit.write_phase_1(items, policy, readers, tmp_path)
    _all_complete(tmp_path, items, policy)
    written = audit.write_phase_2(items, policy, readers, "ana", tmp_path)
    for path in written:
        path.unlink()
    complete(tmp_path, "ana", items, policy, wrong=items[0].ref)
    with pytest.raises(ValueError, match="changed after phase 2"):
        audit.agreement(items, policy, readers, tmp_path)


def test_a_reader_declares_one_kind(readers: list[audit.Reader]) -> None:
    declared = {r.name: r.describe() for r in readers}
    assert declared["ana"] == "a member's own blind reading"
    assert declared["di"] == "a model's proposals, decided by the member di"
    assert declared["model-b"] == "a model reader's alone"
    dup = {**CFG, "readers": [*CFG["readers"], {"name": "ana", "kind": "model-proposed"}]}
    with pytest.raises(ValueError, match="one kind"):
        audit.readers(dup)
    with pytest.raises(ValueError, match="not a member"):
        audit.readers({**CFG, "readers": [{"name": "zz", "kind": "member"}]})
    with pytest.raises(ValueError, match="a model reader"):
        audit.readers({**CFG, "readers": [{"name": "ana", "kind": "model"}]})


def test_the_agreement_keeps_members_and_models_apart_and_reports_per_rule(
    kit: tuple[list[audit.AuditItem], list[audit.PolicyRow]],
    readers: list[audit.Reader],
    tmp_path: Path,
) -> None:
    items, policy = kit
    audit.write_phase_1(items, policy, readers, tmp_path)
    first = items[0].ref
    _all_complete(tmp_path, items, policy)
    complete(tmp_path, "cy", items, policy, wrong=first)
    complete(tmp_path, "di", items, policy, column="proposed_label", wrong=first)
    report = audit.agreement(items, policy, readers, tmp_path)
    assert report["readers"]["ana"]["against_constructed"]["agreements"] == 192
    assert report["readers"]["cy"]["against_constructed"]["agreements"] == 191
    assert report["readers"]["di"]["proposals_changed_by_reviewer"] == 1
    assert report["members"]["names"] == ["ana", "bo", "cy"]
    assert report["members"]["fleiss_kappa"] is not None
    assert report["per_rule"][items[0].rule]["members_disagree"] == 1
    assert report["effective_sample"] == 24
