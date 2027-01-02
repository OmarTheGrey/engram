"""Tests for research/scripts/consolidate_log.py (step-0 task S0.4)."""

import shutil
from pathlib import Path

import pytest

from scripts.consolidate_log import ConsolidationError, consolidate, paragraph

REPO = Path(__file__).resolve().parents[2]
FIXTURE = REPO / "fixtures" / "log"


def fixture_copy(tmp_path: Path) -> Path:
    root = tmp_path / "repo"
    shutil.copytree(FIXTURE / "repo", root)
    return root


def test_fixture_log_produces_byte_identical_drafts(tmp_path: Path) -> None:
    out = tmp_path / "drafts"
    consolidate(FIXTURE / "repo", out)
    expected = sorted(p.name for p in (FIXTURE / "expected").iterdir())
    assert sorted(p.name for p in out.iterdir()) == expected
    for name in expected:
        assert (out / name).read_bytes() == (FIXTURE / "expected" / name).read_bytes(), name


def test_fixture_log_has_ten_entries() -> None:
    entries = [p for p in (FIXTURE / "repo" / "docs" / "log").iterdir() if p.name[0] != "_"]
    assert len(entries) == 10


def test_output_does_not_depend_on_previous_output(tmp_path: Path) -> None:
    out = tmp_path / "drafts"
    consolidate(FIXTURE / "repo", out)
    (out / "stale.md").write_text("left over\n")
    consolidate(FIXTURE / "repo", out)
    assert not (out / "stale.md").exists()


def test_rejects_a_measurement_whose_results_hash_does_not_match_the_manifest(
    tmp_path: Path,
) -> None:
    root = fixture_copy(tmp_path)
    (root / "research" / "results" / "x1-gatemem-2026-10-20.json").write_text('{"tampered": 1}\n')
    with pytest.raises(ConsolidationError) as err:
        consolidate(root, tmp_path / "drafts")
    assert any("sha256 does not match MANIFEST.md" in p for p in err.value.problems)
    assert not (tmp_path / "drafts").exists()


def test_rejects_a_measurement_without_a_config(tmp_path: Path) -> None:
    root = fixture_copy(tmp_path)
    entry = root / "docs" / "log" / "2026-10-20-x1-gatemem-baseline.md"
    entry.write_text(entry.read_text().replace("  - research/configs/x1-gatemem.yaml\n", ""))
    with pytest.raises(ConsolidationError) as err:
        consolidate(root, tmp_path / "drafts")
    assert any(
        "measurement needs a config under research/configs/" in p for p in err.value.problems
    )


CORRECTION = """---
date: 2026-10-24
author: fixture
type: finding
card: X1
chapter: results
pillar: research
hypothesis: H1
evidence:
  - research/results/x1-gatemem-2026-10-20.json
supersedes: docs/log/2026-10-20-x1-gatemem-baseline.md
---

**What.** The baseline entry is restated as a finding.

**Why.** It named no config.

**Result.** The results file is unchanged.

**Consequence.** Nothing.
"""


def _supersede_the_baseline(root: Path, old: str, new: str) -> Path:
    entry = root / "docs" / "log" / "2026-10-20-x1-gatemem-baseline.md"
    entry.write_text(entry.read_text().replace(old, new), newline="\n")
    correction = root / "docs" / "log" / "2026-10-24-x1-correction.md"
    correction.write_text(CORRECTION, encoding="utf-8", newline="\n")
    return entry


def test_a_superseded_measurement_is_not_held_to_the_measurement_rules(tmp_path: Path) -> None:
    root = fixture_copy(tmp_path)
    _supersede_the_baseline(root, "  - research/configs/x1-gatemem.yaml\n", "")
    consolidate(root, tmp_path / "drafts")
    results = (tmp_path / "drafts" / "results.md").read_text(encoding="utf-8")
    assert "GateMem was run under the enforcement condition" not in results
    assert "The baseline entry is restated as a finding." in results


def test_a_superseded_entry_still_needs_its_evidence_paths(tmp_path: Path) -> None:
    root = fixture_copy(tmp_path)
    _supersede_the_baseline(root, "research/configs/x1-gatemem.yaml", "research/configs/gone.yaml")
    with pytest.raises(ConsolidationError) as err:
        consolidate(root, tmp_path / "drafts")
    assert err.value.problems == [
        "docs/log/2026-10-20-x1-gatemem-baseline.md: evidence path does not exist: "
        "research/configs/gone.yaml"
    ]


def test_rejects_an_evidence_path_that_does_not_exist(tmp_path: Path) -> None:
    root = fixture_copy(tmp_path)
    entry = root / "docs" / "log" / "2026-10-18-pi-context-event.md"
    entry.write_text(entry.read_text().replace("fixtures/sessions/", "fixtures/missing/"))
    with pytest.raises(ConsolidationError) as err:
        consolidate(root, tmp_path / "drafts")
    assert any("evidence path does not exist" in p for p in err.value.problems)


def test_rejects_an_unknown_field(tmp_path: Path) -> None:
    root = fixture_copy(tmp_path)
    entry = root / "docs" / "log" / "2026-10-17-bootstrap.md"
    entry.write_text(
        entry.read_text().replace("supersedes: none\n", "supersedes: none\nmood: ok\n")
    )
    with pytest.raises(ConsolidationError) as err:
        consolidate(root, tmp_path / "drafts")
    assert err.value.problems == ["docs/log/2026-10-17-bootstrap.md: unknown field mood"]


def test_a_decision_may_declare_a_deviation_and_no_other_entry_may(tmp_path: Path) -> None:
    """Card PC18's third pass: `deviation`, the paths a deviation from the freeze changed, is an
    optional field of a decision entry (research/analysis/freeze.py reads it)."""
    root = fixture_copy(tmp_path)
    declared = "supersedes: none\ndeviation:\n  - docs/log/2026-10-17-kickoff.md#items\n"
    decision = root / "docs" / "log" / "2026-10-17-pi-as-base.md"
    decision.write_text(decision.read_text().replace("supersedes: none\n", declared))
    consolidate(root, tmp_path / "drafts")
    change = root / "docs" / "log" / "2026-10-17-bootstrap.md"
    change.write_text(change.read_text().replace("supersedes: none\n", declared))
    with pytest.raises(ConsolidationError) as err:
        consolidate(root, tmp_path / "drafts-2")
    assert err.value.problems == [
        "docs/log/2026-10-17-bootstrap.md: deviation is declared only on a decision entry"
    ]


@pytest.mark.parametrize("name", ["prereg-interim", "prereg-v1"])
def test_a_deviation_may_name_a_path_the_milestone_lists_though_it_is_gone(
    tmp_path: Path, name: str
) -> None:
    """A deviation that deletes a covered file names a path no longer in the tree; the freeze
    milestone lists it, so the entry is accepted (card PC18's fourth pass)."""
    root = fixture_copy(tmp_path)
    milestone = root / "research" / "configs" / "freeze" / f"{name}.json"
    milestone.parent.mkdir(parents=True)
    milestone.write_text(
        '{"files": [{"path": "research/analysis/gone.py", "class": "analysis", "sha256": "0"}]}\n'
    )
    decision = root / "docs" / "log" / "2026-10-17-pi-as-base.md"
    declared = "supersedes: none\ndeviation:\n  - research/analysis/gone.py\n"
    decision.write_text(decision.read_text().replace("supersedes: none\n", declared))
    consolidate(root, tmp_path / "drafts")
    decision.write_text(decision.read_text().replace("gone.py", "never.py"))
    with pytest.raises(ConsolidationError) as err:
        consolidate(root, tmp_path / "drafts-2")
    assert err.value.problems == [
        "docs/log/2026-10-17-pi-as-base.md: deviation path does not exist: "
        "research/analysis/never.py"
    ]


def test_skips_the_template(tmp_path: Path) -> None:
    root = fixture_copy(tmp_path)
    (root / "docs" / "log" / "_template.md").write_text("not an entry\n")
    consolidate(root, tmp_path / "drafts")


def test_paragraph_joins_the_four_sections_in_order() -> None:
    body = "\n**What.** A.\n\n**Why.** B\nb.\n\n**Result.** C.\n\n**Consequence.** D.\n"
    assert paragraph(body) == "A. B b. C. D."


def test_the_repository_log_consolidates(tmp_path: Path) -> None:
    # Card PC4 (review PC4-7): make thesis failed on main from #129 to #183 on nine
    # measurement entries, unnoticed, so the drafts the claims check reads went stale.
    # Every entry of the real log must validate, and the drafts must build from it twice
    # byte for byte. Whether the committed drafts are current is make thesis's, not this.
    first = consolidate(REPO, tmp_path / "a")
    second = consolidate(REPO, tmp_path / "b")
    assert [p.name for p in first] == [p.name for p in second]
    for a, b in zip(first, second, strict=True):
        assert a.read_bytes() == b.read_bytes()
