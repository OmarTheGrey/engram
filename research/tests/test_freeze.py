"""The freeze manifest and its milestone (card PC18's fix pass; research/analysis/freeze.py).

The pre-registration's header: the `prereg-interim` tag records the sha256 of "`research/analysis/`
and the scripts that turn a run's rows into its table". The manifest is one record of every file
whose change can alter a registered table or decision: the analysis package, each thesis table
script and the research modules it imports, the converter that writes the session fields and the
modules it imports by value, the thesis table configs less an explicit list of excluded keys, and
the part of each input file a config names that the script reads. The hold is a committed
milestone file at a fixed path, never a config field. Every test here runs on a temporary tree.
"""

from __future__ import annotations

import hashlib
import json
import os
import py_compile
import shutil
import subprocess
import sys
from collections.abc import Iterable
from pathlib import Path
from typing import Any

import pytest

from analysis.freeze import (
    EXCLUDED_KEYS,
    EXPLORATORY,
    REPO,
    FrozenCodeChanged,
    ShadowedModule,
    UnsafePath,
    build_manifest,
    file_sha256,
    freeze_record,
    settle,
    write_milestone,
)

SCRIPT = "research/scripts/table.py"
CONFIG = "research/configs/table.json"
CONVERTER = "packages/runner/src/research/conv.ts"


def write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(text.encode("utf-8"))


def config_text(**overrides: Any) -> str:
    config: dict[str, Any] = {
        "name": "table",
        "statistics": "thesis",
        "seed": 7,
        "seeds": [1],
        "how_to": ["how it is run"],
        "interim_items_from": ["research/configs/interim.json"],
    }
    config.update(overrides)
    return json.dumps(config, indent=2) + "\n"


def tree(tmp_path: Path) -> Path:
    root = tmp_path / "repo"
    write(root / "research/analysis/__init__.py", "")
    write(root / "research/analysis/stats.py", "X = 1\n")
    write(root / "research/scripts/__init__.py", '"""Scripts."""\n')
    write(root / "research/scripts/results_io.py", "import json\nREPO = 1\n")
    write(root / "research/scripts/unused.py", "Y = 2\n")
    write(
        root / SCRIPT,
        "import json\nimport numpy\nfrom analysis.stats import X\n"
        "from scripts.results_io import REPO\n",
    )
    write(
        root / CONVERTER,
        'import type { A } from "../probe.ts";\n'
        'import { b, type C } from "../config.ts";\n'
        'import { z } from "zod";\nexport const x = b;\n',
    )
    write(root / "packages/runner/src/config.ts", "export const b = 1;\n")
    write(root / "packages/runner/src/probe.ts", "export type A = 1;\n")
    write(root / CONFIG, config_text())
    write(
        root / "research/configs/interim.json",
        json.dumps({"benchmark": "gatemem", "items": ["a", "b"], "spend_cap_usd": 0}) + "\n",
    )
    write(
        root / "docs/log/2026-12-20-x-decision-deviation.md",
        entry_text(
            "A deviation: research/analysis/stats.py changed after the tag, because of a bug."
        ),
    )
    return root


def entry_text(body: str, declared: tuple[str, ...] = ("research/analysis/stats.py",)) -> str:
    """A decision entry whose frontmatter declares the deviation's paths (`deviation:`)."""
    field = "deviation:\n" + "".join(f"  - {p}\n" for p in declared) if declared else ""
    return f"---\ndate: 2026-12-20\ntype: decision\n{field}---\n\n{body}\n"


LISTS: dict[str, Any] = {"scripts": (SCRIPT,), "configs": (CONFIG,), "converter": (CONVERTER,)}


def manifest(root: Path) -> dict[str, Any]:
    return build_manifest(root, **LISTS)


def record(root: Path, **kwargs: Any) -> dict[str, Any]:
    return freeze_record(root, **LISTS, **kwargs)


def freeze(root: Path, *, committed: bool = True) -> Path:
    """Write the milestone and, as the orchestrating session does at the tag, commit it."""
    path = write_milestone("prereg-interim", root, tag="prereg-interim", date="2026-12-20", **LISTS)
    if committed:
        commit(root, "the freeze")
    return path


def git(root: Path, *args: str) -> str:
    env = {
        **os.environ,
        "GIT_AUTHOR_NAME": "t",
        "GIT_AUTHOR_EMAIL": "t@example.invalid",
        "GIT_COMMITTER_NAME": "t",
        "GIT_COMMITTER_EMAIL": "t@example.invalid",
        "GIT_CONFIG_NOSYSTEM": "1",
        "GIT_CONFIG_GLOBAL": os.devnull,
    }
    done = subprocess.run(["git", *args], cwd=root, check=True, capture_output=True, env=env)
    return done.stdout.decode("utf-8")


def commit(root: Path, message: str = "the tree") -> None:
    """Commit everything in `root`, a git repository from the first call on."""
    if not (root / ".git").exists():
        git(root, "init", "-q")
    git(root, "add", "-A")
    git(root, "commit", "-q", "--allow-empty", "-m", message)


ENTRY = "docs/log/2026-12-20-x-decision-deviation.md"


def test_the_manifest_covers_each_class_and_nothing_else_in_a_fixed_order(tmp_path: Path) -> None:
    root = tree(tmp_path)
    files = manifest(root)["files"]
    classes = {f["path"]: f["class"] for f in files}
    assert classes == {
        "research/analysis/__init__.py": "analysis",
        "research/analysis/stats.py": "analysis",
        SCRIPT: "script",
        "research/scripts/__init__.py": "helper",
        "research/scripts/results_io.py": "helper",
        CONVERTER: "converter",
        "packages/runner/src/config.ts": "converter",
        CONFIG: "config",
        "research/configs/interim.json#items": "input",
    }
    assert [f["path"] for f in files] == sorted(classes)
    assert manifest(root) == manifest(root)
    assert len(manifest(root)["combined_sha256"]) == 64


def test_the_excluded_config_keys_are_named(tmp_path: Path) -> None:
    assert set(EXCLUDED_KEYS) == {"how_to", "hold_to", "comment", "comments"}


def test_line_endings_do_not_move_the_manifest(tmp_path: Path) -> None:
    root = tree(tmp_path)
    before = manifest(root)
    for rel in ("research/analysis/stats.py", SCRIPT, CONVERTER, CONFIG):
        path = root / rel
        path.write_bytes(path.read_bytes().replace(b"\n", b"\r\n"))
    assert manifest(root) == before


@pytest.mark.parametrize(
    ("rel", "text"),
    [
        ("research/analysis/stats.py", "X = 2\n"),
        (
            SCRIPT,
            "import json\nfrom analysis.stats import X\nfrom scripts.results_io import REPO\n",
        ),
        ("research/scripts/results_io.py", "import json\nREPO = 2\n"),
        ("research/scripts/__init__.py", "import os\nos.environ['X'] = '1'\n"),
        (CONVERTER, 'import { b } from "../config.ts";\nexport const x = b + 1;\n'),
        ("packages/runner/src/config.ts", "export const b = 2;\n"),
        (CONFIG, config_text(seed=8)),
        (CONFIG, config_text(seeds=[1, 2])),
        (
            "research/configs/interim.json",
            json.dumps({"benchmark": "gatemem", "items": ["a"], "spend_cap_usd": 0}) + "\n",
        ),
    ],
)
def test_a_change_to_any_covered_file_is_refused(tmp_path: Path, rel: str, text: str) -> None:
    root = tree(tmp_path)
    freeze(root)
    write(root / rel, text)
    with pytest.raises(FrozenCodeChanged, match=rel.split("#")[0]):
        record(root, deviation=None)


@pytest.mark.parametrize(
    ("rel", "text"),
    [
        (CONFIG, config_text(how_to=["another explanation"])),
        (CONFIG, config_text(comment="a note")),
        (
            "research/configs/interim.json",
            json.dumps({"benchmark": "gatemem", "items": ["a", "b"], "spend_cap_usd": 5}) + "\n",
        ),
        ("research/scripts/unused.py", "Y = 3\n"),
        ("packages/runner/src/probe.ts", "export type A = 2;\n"),
    ],
)
def test_a_change_outside_the_manifest_is_not_refused(tmp_path: Path, rel: str, text: str) -> None:
    root = tree(tmp_path)
    freeze(root)
    write(root / rel, text)
    assert record(root, deviation=None)["differing"] == []


def test_a_hold_in_a_config_changes_nothing(tmp_path: Path) -> None:
    root = tree(tmp_path)
    before = manifest(root)
    write(root / CONFIG, config_text(hold_to={"analysis_sha256": "0" * 64}))
    assert manifest(root) == before
    freeze(root)
    write(root / CONFIG, config_text())
    assert record(root, deviation=None)["differing"] == []


def test_with_no_milestone_a_script_runs_and_says_no_freeze_was_taken(tmp_path: Path) -> None:
    """Card PC21: no flag, no tag; the record is plain about what is missing and what ran."""
    root = tree(tmp_path)
    commit(root)
    held = record(root, deviation=None)
    assert held["held_to"] is None
    assert held["reason"].startswith("no freeze was taken")
    assert held["analysis_sha256"] == manifest(root)["combined_sha256"]
    assert held["milestone"] is None and held["manifest"] == manifest(root)


def test_the_record_dates_the_analysis_by_the_last_commit_that_changed_it(tmp_path: Path) -> None:
    root = tree(tmp_path)
    commit(root, "the analysis")
    dated = git(root, "rev-parse", "HEAD").strip()
    assert record(root, deviation=None)["commit"] == {
        "sha": dated,
        "uncommitted": [],
        "reason": None,
    }
    # A later commit that touches no covered file leaves the record, and so a rerun's bytes, alone.
    before = record(root, deviation=None)
    write(root / "research/scripts/unused.py", "Y = 3\n")
    commit(root, "elsewhere")
    assert git(root, "rev-parse", "HEAD").strip() != dated
    assert record(root, deviation=None) == before
    # A covered file changed and not committed is named: that analysis is dated by no commit.
    write(root / "research/analysis/stats.py", "X = 9\n")
    held = record(root, deviation=None)
    assert held["commit"] == {
        "sha": dated,
        "uncommitted": ["research/analysis/stats.py"],
        "reason": None,
    }
    assert held["analysis_sha256"] != before["analysis_sha256"]
    # The record says that a commit dates the analysis only when one does.
    assert "the commit named dates it" in before["reason"]
    assert "the commit named dates it" not in held["reason"]
    assert "no commit dates it: research/analysis/stats.py" in held["reason"]


def test_a_deleted_analysis_file_is_seen_before_and_after_its_commit(tmp_path: Path) -> None:
    """A file gone from the tree is in no manifest, so the folder itself is asked of git."""
    root = tree(tmp_path)
    write(root / "research/analysis/old.py", "Y = 1\n")
    commit(root, "the analysis")
    before = record(root, deviation=None)
    (root / "research/analysis/old.py").unlink()
    gone = record(root, deviation=None)
    assert gone["analysis_sha256"] != before["analysis_sha256"]
    assert gone["commit"]["uncommitted"] == ["research/analysis/old.py"]
    assert "no commit dates it" in gone["reason"]
    commit(root, "the deletion")
    after = record(root, deviation=None)
    assert after["analysis_sha256"] == gone["analysis_sha256"]
    assert after["commit"] == {
        "sha": git(root, "rev-parse", "HEAD").strip(),
        "uncommitted": [],
        "reason": None,
    }


def shallow_clone(root: Path, into: Path) -> Path:
    git(root, "clone", "-q", "--depth", "1", root.as_uri(), str(into))
    return into


def test_where_the_history_cannot_be_read_no_freeze_is_not_claimed(tmp_path: Path) -> None:
    """A milestone taken, then deleted: refused with its history, unknowable without it."""
    root = tree(tmp_path)
    path = freeze(root)
    path.unlink()
    commit(root, "the freeze removed")
    with pytest.raises(FrozenCodeChanged, match="the history holds"):
        record(root, deviation=None)
    shallow = record(shallow_clone(root, tmp_path / "shallow"), deviation=None)
    bare = tree(tmp_path / "bare")
    for held, why in (
        (shallow, "a shallow clone"),
        (record(bare, deviation=None), "not run in a git repository"),
    ):
        assert held["held_to"] is None
        assert held["reason"].startswith("whether a freeze was taken cannot be known here")
        assert why in held["reason"] and "no freeze was taken:" not in held["reason"]
        assert held["commit"]["sha"] is None
        settled = settle({"decides": True, "decision": {"h1": "supported"}}, held)
        assert settled["decides"] is False and settled[EXPLORATORY] == held["reason"]


def test_a_table_held_to_no_milestone_keeps_no_verdict() -> None:
    table = {
        "decides": True,
        "decision": {
            "primary": "supported",
            "secondary": "contradicts",
            "h1": "not supported",
            "reasons": ["with none H1 is undecided"],
        },
        "holm": {"adjusted": 0.01},
    }
    loose = settle(table, {"held_to": None, "reason": "no freeze was taken: x"})
    assert loose["decides"] is False and "decision" not in loose
    assert loose[EXPLORATORY] == "no freeze was taken: x"
    assert loose["holm"] == table["holm"]
    reading = loose["exploratory_reading"]
    assert reading["primary"] == "the rule would be met"
    assert reading["h1"] == "the rule would not be met"
    assert "no decision" in reading["reads_as"]
    for word in ("supported", "undecided"):
        assert word not in json.dumps(reading)
    held = {"held_to": "c" * 64, "reason": None}
    assert settle(table, held) == {**table, "freeze": held}


def test_with_no_freeze_taken_a_deviation_is_refused(tmp_path: Path) -> None:
    root = tree(tmp_path)
    commit(root)
    with pytest.raises(FrozenCodeChanged, match="no freeze was taken"):
        record(root, deviation=root / ENTRY)


def test_a_freeze_taken_for_prereg_v1_is_held_to_with_no_interim_one(tmp_path: Path) -> None:
    """The freeze tool stands for the tag before the first paid call."""
    root = tree(tmp_path)
    write_milestone("prereg-v1", root, tag="prereg-v1", date="2027-01-24", **LISTS)
    commit(root, "the freeze")
    git(root, "tag", "prereg-v1")
    held = record(root, deviation=None)
    assert held["milestone"]["name"] == "prereg-v1"
    assert held["milestone"]["tags_checked"] == ["prereg-v1"]
    assert held["held_to"] == held["analysis_sha256"] == manifest(root)["combined_sha256"]
    write(root / "research/analysis/stats.py", "X = 2\n")
    with pytest.raises(FrozenCodeChanged, match=r"research/analysis/stats\.py differ"):
        record(root, deviation=None)


def test_a_later_freeze_replaces_an_interim_one(tmp_path: Path) -> None:
    root = tree(tmp_path)
    freeze(root)
    write(root / "research/analysis/stats.py", "X = 2\n")
    write_milestone("prereg-v1", root, tag="prereg-v1", date="2027-01-24", **LISTS)
    commit(root, "the second freeze")
    assert record(root, deviation=None)["milestone"]["name"] == "prereg-v1"


@pytest.mark.parametrize("name", ["prereg-v1", "prereg-v2", "prereg-v11"])
def test_any_version_the_registration_may_tag_is_held_to(tmp_path: Path, name: str) -> None:
    root = tree(tmp_path)
    write_milestone(name, root, tag=name, date="2027-02-01", **LISTS)
    commit(root, "the freeze")
    git(root, "tag", name)
    assert record(root, deviation=None)["milestone"]["name"] == name
    write(root / "research/analysis/stats.py", "X = 2\n")
    with pytest.raises(FrozenCodeChanged, match=f"{name}.json"):
        record(root, deviation=None)


def test_the_highest_version_governs(tmp_path: Path) -> None:
    root = tree(tmp_path)
    for n, name in enumerate(("prereg-v2", "prereg-v10", "prereg-v9"), start=2):
        write(root / "research/analysis/stats.py", f"X = {n}\n")
        write_milestone(name, root, tag=name, date="2027-02-01", **LISTS)
    commit(root, "three freezes")
    with pytest.raises(FrozenCodeChanged, match=r"prereg-v10\.json"):
        record(root, deviation=None)
    write(root / "research/analysis/stats.py", "X = 3\n")
    commit(root, "as v10 has it")
    assert record(root, deviation=None)["milestone"]["name"] == "prereg-v10"


def test_the_first_draft_s_tag_is_no_freeze(tmp_path: Path) -> None:
    """`prereg-v0` is older than the freeze and no run is held to it."""
    root = tree(tmp_path)
    commit(root)
    git(root, "tag", "prereg-v0")
    assert record(root, deviation=None)["held_to"] is None


@pytest.mark.parametrize(
    "name", ["another", "prereg-v0", "prereg-v01", "prereg-V1", "prereg", "x/y"]
)
def test_a_milestone_of_any_other_name_is_not_written(tmp_path: Path, name: str) -> None:
    root = tree(tmp_path)
    with pytest.raises(ValueError, match="prereg-vN"):
        write_milestone(name, root, tag=name, date="2027-02-01", **LISTS)
    assert not (root / "research/configs/freeze").exists()


@pytest.mark.parametrize(
    "stray", ["another.json", "prereg-v1-old.json", "prereg-v0.json", "x.JSON"]
)
def test_any_other_json_in_the_freeze_folder_is_refused(tmp_path: Path, stray: str) -> None:
    root = tree(tmp_path)
    write(root / "research/configs/freeze" / stray, "{}\n")
    commit(root)
    with pytest.raises(FrozenCodeChanged, match=stray):
        record(root, deviation=None)
    freeze(root)
    with pytest.raises(FrozenCodeChanged, match=stray):
        record(root, deviation=None)


@pytest.mark.parametrize("name", ["prereg-v1", "prereg-interim", "prereg-v2"])
def test_a_tag_made_with_no_milestone_is_never_taken_for_no_freeze(
    tmp_path: Path, name: str
) -> None:
    root = tree(tmp_path)
    commit(root)
    git(root, "tag", name)
    with pytest.raises(FrozenCodeChanged, match=f"tag {name}"):
        record(root, deviation=None)


def test_a_milestone_present_is_held_to(tmp_path: Path) -> None:
    root = tree(tmp_path)
    freeze(root)
    held = record(root, deviation=None)
    assert held["milestone"]["name"] == "prereg-interim"
    assert held["held_to"] == manifest(root)["combined_sha256"]
    assert held["differing"] == [] and held["deviation"] is None


def test_a_milestone_removed_after_it_existed_is_never_taken_for_no_freeze(tmp_path: Path) -> None:
    root = tree(tmp_path)
    git(root, "init", "-q")
    git(root, "add", "-A")
    git(root, "commit", "-q", "-m", "before")
    path = freeze(root)
    path.unlink()
    git(root, "commit", "-q", "-am", "the freeze removed")
    with pytest.raises(FrozenCodeChanged, match="the history holds"):
        record(root, deviation=None)


def changed_and_committed(tmp_path: Path, entry_text: str | None = None) -> tuple[Path, Path]:
    """A frozen tree whose analysis file then changed, its deviation entry committed."""
    root = tree(tmp_path)
    freeze(root)
    entry = root / ENTRY
    if entry_text is not None:
        write(entry, entry_text)
    commit(root)
    write(root / "research/analysis/stats.py", "X = 2\n")
    return root, entry


def test_a_deviation_entry_naming_the_changed_file_lets_it_run_and_is_recorded(
    tmp_path: Path,
) -> None:
    root, entry = changed_and_committed(tmp_path)
    held = record(root, deviation=entry)
    assert held["differing"] == ["research/analysis/stats.py"]
    assert held["deviation"]["path"] == ENTRY
    assert len(held["deviation"]["sha256"]) == 64


def test_a_deviation_entry_that_names_another_file_is_refused(tmp_path: Path) -> None:
    root, entry = changed_and_committed(tmp_path)
    write(root / SCRIPT, "import json\nfrom analysis.stats import X\n")
    with pytest.raises(FrozenCodeChanged, match=r"declares|names"):
        record(root, deviation=entry)


@pytest.mark.parametrize(
    "body",
    [
        "Not a deviation of research/analysis/stats.pyx, which changed.",
        "A deviation of research/analysis/stats.py.bak, which changed.",
        "A deviation of my/research/analysis/stats.py, which changed.",
        "A deviation of research/analysis/stats.pyc.",
    ],
)
def test_a_deviation_entry_must_name_each_file_as_a_whole_path(tmp_path: Path, body: str) -> None:
    """Probe P12d of the re-review: a substring of a longer path names nothing."""
    root, entry = changed_and_committed(tmp_path, entry_text(body))
    with pytest.raises(FrozenCodeChanged, match="names"):
        record(root, deviation=entry)


@pytest.mark.parametrize(
    "body",
    [
        "A deviation: research/analysis/stats.py.",
        "A deviation (`research/analysis/stats.py`), because of a bug.",
        "A deviation of research/analysis/stats.py, and nothing else.",
    ],
)
def test_a_whole_path_before_punctuation_names_the_file(tmp_path: Path, body: str) -> None:
    root, entry = changed_and_committed(tmp_path, entry_text(body))
    assert record(root, deviation=entry)["differing"] == ["research/analysis/stats.py"]


def test_an_uncommitted_deviation_entry_is_refused(tmp_path: Path) -> None:
    root = tree(tmp_path)
    freeze(root)
    entry = root / ENTRY
    entry.unlink()
    commit(root)
    write(
        entry,
        entry_text("A deviation: research/analysis/stats.py."),
    )
    write(root / "research/analysis/stats.py", "X = 2\n")
    with pytest.raises(FrozenCodeChanged, match="committed"):
        record(root, deviation=entry)


def test_a_deviation_entry_edited_after_its_commit_is_refused(tmp_path: Path) -> None:
    root, entry = changed_and_committed(tmp_path)
    write(entry, entry.read_text(encoding="utf-8") + "\nA line added after the commit.\n")
    with pytest.raises(FrozenCodeChanged, match="committed"):
        record(root, deviation=entry)


def test_a_deviation_entry_outside_a_git_repository_is_refused(tmp_path: Path) -> None:
    root = tree(tmp_path)
    freeze(root, committed=False)
    write(root / "research/analysis/stats.py", "X = 2\n")
    with pytest.raises(FrozenCodeChanged, match="committed"):
        record(root, deviation=root / ENTRY)


@pytest.mark.parametrize(
    "text",
    [
        "---\ndate: 2026-12-20\ntype: finding\n---\n\nA deviation: research/analysis/stats.py.\n",
        "---\ndate: 2026-12-20\ntype: decision\n---\n\nresearch/analysis/stats.py changed.\n",
        "no frontmatter, a deviation: research/analysis/stats.py\n",
    ],
)
def test_a_deviation_entry_must_be_a_decision_that_says_deviation(
    tmp_path: Path, text: str
) -> None:
    root, entry = changed_and_committed(tmp_path, text)
    with pytest.raises(FrozenCodeChanged):
        record(root, deviation=entry)


def test_a_deviation_entry_outside_the_log_is_refused(tmp_path: Path) -> None:
    root, _ = changed_and_committed(tmp_path)
    entry = root / "notes.md"
    write(entry, (root / ENTRY).read_text())
    with pytest.raises(FrozenCodeChanged, match="docs/log"):
        record(root, deviation=entry)


# The third pass (the focused re-review): the body alone declares nothing. "Not a deviation of
# research/analysis/cluster.py" passed a substring check; the entry's frontmatter must declare the
# deviation (`deviation:`, the paths), and its body must still name each path whole.


@pytest.mark.parametrize(
    "text",
    [
        entry_text("Not a deviation of research/analysis/stats.py.", declared=()),
        entry_text("A deviation of research/analysis/stats.py.", declared=()),
        entry_text("A deviation of research/analysis/stats.py.", declared=("research/x.py",)),
    ],
)
def test_a_deviation_must_be_declared_in_the_frontmatter_for_each_file(
    tmp_path: Path, text: str
) -> None:
    root, entry = changed_and_committed(tmp_path, text)
    with pytest.raises(FrozenCodeChanged, match="frontmatter"):
        record(root, deviation=entry)


def test_a_declared_deviation_is_recorded_with_its_declared_paths(tmp_path: Path) -> None:
    root, entry = changed_and_committed(tmp_path)
    held = record(root, deviation=entry)
    assert held["deviation"]["declared"] == ["research/analysis/stats.py"]


def test_the_milestone_file_holds_the_manifest_and_is_never_overwritten(tmp_path: Path) -> None:
    root = tree(tmp_path)
    path = freeze(root)
    assert path == root / "research/configs/freeze/prereg-interim.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    assert data["name"] == "prereg-interim" and data["tag"] == "prereg-interim"
    assert data["date"] == "2026-12-20"
    assert data["combined_sha256"] == manifest(root)["combined_sha256"]
    assert data["files"] == manifest(root)["files"]
    with pytest.raises(FileExistsError):
        freeze(root)


# The milestone itself (the re-review's finding 1). Probe P11: append a line to an analysis file,
# rewrite that file's hash in the milestone and leave its combined hash: it ran, differing [].


def rewrite_hash(path: Path, rel: str, digest: str, *, combined: bool) -> None:
    data = json.loads(path.read_text(encoding="utf-8"))
    for entry in data["files"]:
        if entry["path"] == rel:
            entry["sha256"] = digest
    if combined:
        listing = "".join(f"{f['path']}\t{f['class']}\t{f['sha256']}\n" for f in data["files"])
        data["combined_sha256"] = hashlib.sha256(listing.encode()).hexdigest()
    path.write_text(json.dumps(data, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def test_a_milestone_whose_files_do_not_give_its_combined_hash_is_refused(tmp_path: Path) -> None:
    root = tree(tmp_path)
    path = freeze(root)
    stats = root / "research/analysis/stats.py"
    write(stats, "X = 1\nX = 2\n")
    rewrite_hash(path, "research/analysis/stats.py", file_sha256(stats), combined=False)
    with pytest.raises(FrozenCodeChanged, match="combined"):
        record(root, deviation=None)


@pytest.mark.parametrize(
    "edit",
    [
        lambda d: d.update(files=[*d["files"], d["files"][0]]),
        lambda d: d["files"][0].update({"class": "input"}),
        lambda d: d.update(name="another"),
        lambda d: d.pop("files"),
    ],
)
def test_a_malformed_milestone_is_refused(tmp_path: Path, edit: Any) -> None:
    root = tree(tmp_path)
    path = freeze(root)
    data = json.loads(path.read_text(encoding="utf-8"))
    edit(data)
    path.write_text(json.dumps(data) + "\n", encoding="utf-8")
    with pytest.raises(FrozenCodeChanged, match="milestone"):
        record(root, deviation=None)


def test_once_the_tag_exists_the_milestone_must_equal_the_tagged_copy(tmp_path: Path) -> None:
    root = tree(tmp_path)
    path = freeze(root)
    commit(root, "the freeze")
    git(root, "tag", "prereg-interim")
    held = record(root, deviation=None)
    assert held["milestone"]["tags_checked"] == ["prereg-interim"]
    stats = root / "research/analysis/stats.py"
    write(stats, "X = 1\nX = 2\n")
    rewrite_hash(path, "research/analysis/stats.py", file_sha256(stats), combined=True)
    with pytest.raises(FrozenCodeChanged, match="tag"):
        record(root, deviation=None)
    commit(root, "the milestone rewritten and committed")
    with pytest.raises(FrozenCodeChanged, match="tag"):
        record(root, deviation=None)


def test_a_tag_whose_tree_holds_no_milestone_is_refused(tmp_path: Path) -> None:
    root = tree(tmp_path)
    commit(root, "before the freeze")
    git(root, "tag", "prereg-interim")
    freeze(root)
    commit(root, "the freeze, after the tag")
    with pytest.raises(FrozenCodeChanged, match="tag"):
        record(root, deviation=None)


def test_line_endings_alone_do_not_part_the_milestone_from_its_tag(tmp_path: Path) -> None:
    root = tree(tmp_path)
    path = freeze(root)
    commit(root, "the freeze")
    git(root, "tag", "prereg-interim")
    path.write_bytes(path.read_bytes().replace(b"\n", b"\r\n"))
    assert record(root, deviation=None)["differing"] == []


def test_every_result_records_the_milestone_files_own_sha256(tmp_path: Path) -> None:
    root = tree(tmp_path)
    assert record(root, deviation=None)["milestone"] is None
    path = freeze(root)
    held = record(root, deviation=None)
    assert held["milestone"]["file_sha256"] == file_sha256(path)
    assert held["milestone"]["tags_checked"] == []


# Before the tag there was no anchor (the third pass): an uncommitted milestone rewritten
# consistently with its own combined hash was accepted.


def test_an_uncommitted_milestone_is_refused(tmp_path: Path) -> None:
    root = tree(tmp_path)
    commit(root, "before the freeze")
    freeze(root, committed=False)
    with pytest.raises(FrozenCodeChanged, match="committed"):
        record(root, deviation=None)


def test_a_milestone_rewritten_consistently_after_its_commit_is_refused_before_the_tag(
    tmp_path: Path,
) -> None:
    root = tree(tmp_path)
    path = freeze(root)
    stats = root / "research/analysis/stats.py"
    write(stats, "X = 1\nX = 2\n")
    rewrite_hash(path, "research/analysis/stats.py", file_sha256(stats), combined=True)
    with pytest.raises(FrozenCodeChanged, match="committed"):
        record(root, deviation=None)


def test_without_a_local_tag_the_result_says_the_tag_check_did_not_run(tmp_path: Path) -> None:
    root = tree(tmp_path)
    freeze(root)
    check = record(root, deviation=None)["milestone"]["tag_check"]
    assert check["ran"] is False and "prereg-interim" in check["reason"]
    git(root, "tag", "prereg-interim")
    check = record(root, deviation=None)["milestone"]["tag_check"]
    assert check == {"ran": True, "reason": None}


# Run-time inputs outside the manifest (the third pass): what the converter's command read is
# recorded in the result, path and sha256, without entering the frozen manifest.


def test_the_converters_run_time_inputs_are_recorded_beside_the_manifest(tmp_path: Path) -> None:
    root = tree(tmp_path)
    write(
        root / "Makefile",
        "h1-thesis-table: ## the table\n"
        "\tnode packages/runner/scripts/h1-sessions.ts --config research/configs/pilot-a.json "
        "--run x --config research/configs/table.json --out y\n"
        "\tpython research/scripts/table.py\n\nother:\n\techo other\n",
    )
    write(root / "research/configs/pilot-a.json", '{"name": "pilot-a"}\n')
    write(root / "fixtures/bench/gatemem/manifest.json", '{"files": []}\n')
    held = record(root, deviation=None)
    inputs = {i["path"]: i["sha256"] for i in held["runtime_inputs"]}
    assert set(inputs) == {
        "Makefile#h1-thesis-table",
        "research/configs/pilot-a.json",
        "fixtures/bench/gatemem/manifest.json",
    }
    assert inputs["research/configs/pilot-a.json"] == file_sha256(
        root / "research/configs/pilot-a.json"
    )
    assert not any(f["path"].startswith("Makefile") for f in held["manifest"]["files"])
    before = inputs["Makefile#h1-thesis-table"]
    write(root / "Makefile", (root / "Makefile").read_text() + "\n# a comment elsewhere\n")
    again = {i["path"]: i["sha256"] for i in record(root, deviation=None)["runtime_inputs"]}
    assert again["Makefile#h1-thesis-table"] == before


# Coverage (the re-review's finding 2): every file the thesis scripts and the converter run.
# Probe P3: research/scripts/__init__.py runs on `from scripts.results_io import ...`. Probe P4:
# packages/runner/src/journal.ts runs as an import of an import. And a workspace package import
# (@engram/bench) runs its source files.


def ts_tree(tmp_path: Path) -> Path:
    root = tree(tmp_path)
    write(
        root / CONVERTER,
        'import type { A } from "../probe.ts";\n'
        'import { b, type C } from "../config.ts";\n'
        'import { loadCases } from "@engram/bench";\n'
        'import "./side.ts";\n'
        'import {\n  multi,\n  type Other,\n} from "./multi.ts";\n'
        "export const x = b + multi;\n"
        'export const lazy = () => import("./lazy.ts");\n',
    )
    write(
        root / "packages/runner/src/config.ts",
        'import { forEachJsonl } from "./journal.ts";\nexport const b = 1;\n',
    )
    write(root / "packages/runner/src/journal.ts", "export const forEachJsonl = 1;\n")
    write(root / "packages/runner/src/research/side.ts", "globalThis.x = 1;\n")
    write(root / "packages/runner/src/research/multi.ts", "export const multi = 1;\n")
    write(root / "packages/runner/src/research/lazy.ts", "export const lazy = 1;\n")
    write(
        root / "packages/bench/package.json",
        json.dumps({"name": "@engram/bench", "exports": {".": "./src/index.ts"}}) + "\n",
    )
    write(
        root / "packages/bench/src/index.ts",
        'export * from "./cases.ts";\nexport type { T } from "./types.ts";\n'
        'export { other } from "./other.js";\n',
    )
    write(root / "packages/bench/src/cases.ts", "export const loadCases = 1;\n")
    write(root / "packages/bench/src/other.ts", "export const other = 1;\n")
    write(root / "packages/bench/src/types.ts", "export type T = 1;\n")
    write(root / "pnpm-workspace.yaml", "packages:\n  - packages/*\n\nallowBuilds:\n  x: true\n")
    return root


def test_the_manifest_walks_typescript_value_imports_transitively_and_into_workspace_packages(
    tmp_path: Path,
) -> None:
    root = ts_tree(tmp_path)
    classes = {f["path"]: f["class"] for f in manifest(root)["files"]}
    for rel in (
        CONVERTER,
        "packages/runner/src/config.ts",
        "packages/runner/src/journal.ts",
        "packages/runner/src/research/side.ts",
        "packages/runner/src/research/multi.ts",
        "packages/runner/src/research/lazy.ts",
        "packages/bench/src/index.ts",
        "packages/bench/src/cases.ts",
        "packages/bench/src/other.ts",
    ):
        assert classes.get(rel) == "converter", rel
    assert "packages/runner/src/probe.ts" not in classes
    assert "packages/bench/src/types.ts" not in classes


def test_a_change_two_imports_deep_or_inside_a_workspace_package_is_refused(
    tmp_path: Path,
) -> None:
    root = ts_tree(tmp_path)
    freeze(root)
    write(root / "packages/runner/src/journal.ts", "export const forEachJsonl = 2;\n")
    write(root / "packages/bench/src/cases.ts", "export const loadCases = 2;\n")
    with pytest.raises(FrozenCodeChanged) as refused:
        record(root, deviation=None)
    assert "packages/runner/src/journal.ts" in str(refused.value)
    assert "packages/bench/src/cases.ts" in str(refused.value)


def test_every_parent_package_of_a_covered_python_module_is_covered(tmp_path: Path) -> None:
    root = tree(tmp_path)
    write(root / "research/scripts/deep/__init__.py", "")
    write(root / "research/scripts/deep/inner.py", "from .sibling import Z\n")
    write(root / "research/scripts/deep/sibling.py", "Z = 1\n")
    write(root / SCRIPT, "from scripts.deep.inner import Z\n")
    classes = {f["path"]: f["class"] for f in manifest(root)["files"]}
    for rel in (
        "research/scripts/__init__.py",
        "research/scripts/deep/__init__.py",
        "research/scripts/deep/inner.py",
        "research/scripts/deep/sibling.py",
    ):
        assert classes.get(rel) == "helper", rel


def test_the_repositorys_manifest_covers_the_thesis_scripts_converter_and_configs() -> None:
    files = {f["path"]: f["class"] for f in build_manifest()["files"]}
    for script in (
        "h1_table.py",
        "h2_table.py",
        "h4_table.py",
        "residual_leaks.py",
        "judge_check.py",
        "instruction_arm.py",
        "f2_figure.py",
        "guard_baselines.py",
        "h3_lint_delta.py",
    ):
        assert files[f"research/scripts/{script}"] == "script"
    assert files["research/scripts/results_io.py"] == "helper"
    assert files["research/scripts/__init__.py"] == "helper"
    assert files["research/analysis/cluster.py"] == "analysis"
    assert files["packages/runner/src/research/h1-sessions.ts"] == "converter"
    assert files["packages/runner/scripts/h1-sessions.ts"] == "converter"
    assert files["packages/runner/src/research/h1-rows.ts"] == "converter"
    assert files["packages/runner/src/journal.ts"] == "converter"
    assert files["packages/bench/src/index.ts"] == "converter"
    # Card GV47: the judge check's runner half and the judge it calls.
    assert files["packages/runner/src/judge-check.ts"] == "converter"
    assert files["packages/runner/src/judge.ts"] == "converter"
    assert files["research/analysis/judge_check.py"] == "analysis"
    for config in (
        "h1-table-thesis",
        "h2-table",
        "h4-table",
        "residual-leaks",
        "judge-check-table",
        "judge-check-table-fixture",
        "instruction-arm",
        "f2-figure",
        # Every config of a covered script, its fixture's included: one left out is refused the
        # day a freeze is taken, and no run before it shows so.
        "guard-baselines",
        "guard-baselines-fixture",
        "h3-lint-delta",
        "h3-lint-delta-fixture",
    ):
        assert files[f"research/configs/{config}.json"] == "config"
    assert files["research/configs/pilot-h4-gemma-4-31b.json#items"] == "input"
    assert files["research/results/h1-refusal-leaks.json#items"] == "input"
    assert files["research/configs/judge-check.json#draw"] == "input"
    assert files["research/configs/judge-check-fixture.json#draw"] == "input"


def python_graph(script: str, tmp_path: Path) -> set[str]:
    """Every repository file Python executes when the Makefile's command runs the script:
    `python research/scripts/<script>.py`, so `sys.path[0]` is research/scripts/ (the third pass:
    importing `scripts.<script>` from research/ hid a file there shadowing a top-level import).
    A `sitecustomize` on PYTHONPATH writes `sys.modules`' files at exit; `--help` makes the
    script exit after its imports, writing nothing."""
    hook = tmp_path / "hook"
    hook.mkdir()
    (hook / "sitecustomize.py").write_text(
        "import atexit, json, os, sys\n"
        "def _dump():\n"
        "    files = [getattr(m, '__file__', None) or '' for m in list(sys.modules.values())]\n"
        "    with open(os.environ['PC18_GRAPH_OUT'], 'w', encoding='utf-8') as out:\n"
        "        json.dump(sorted(set(files)), out)\n"
        "atexit.register(_dump)\n",
        encoding="utf-8",
    )
    out = tmp_path / "graph.json"
    subprocess.run(
        [sys.executable, "-P", f"research/scripts/{script}.py", "--help"],
        cwd=REPO,
        capture_output=True,
        text=True,
        check=True,
        env={**os.environ, "PYTHONPATH": str(hook), "PC18_GRAPH_OUT": str(out)},
    )
    return within_repo(json.loads(out.read_text(encoding="utf-8")))


def within_repo(paths: Iterable[str]) -> set[str]:
    out: set[str] = set()
    repo = REPO.resolve()
    for name in paths:
        if not name:
            continue
        path = Path(name).resolve()
        if repo not in path.parents:
            continue
        rel = path.relative_to(repo)
        if rel.parts[0] in (".venv", "node_modules") or "node_modules" in rel.parts:
            continue
        out.add(rel.as_posix())
    return out


@pytest.mark.parametrize(
    "script",
    [
        "h1_table",
        "h2_table",
        "h4_table",
        "residual_leaks",
        "judge_check",
        "instruction_arm",
        "f2_figure",
        "guard_baselines",
        "h3_lint_delta",
    ],
)
def test_every_file_a_thesis_script_runs_is_in_the_manifest(script: str, tmp_path: Path) -> None:
    covered = {f["path"] for f in build_manifest()["files"]}
    ran = python_graph(script, tmp_path)
    assert f"research/scripts/{script}.py" in ran
    assert "research/scripts/__init__.py" in ran
    assert sorted(ran - covered) == []


# Shadowing (the third pass, the blocking gap). The Makefile runs `python research/scripts/x.py`,
# so Python searches research/scripts/ before anything else for every import. The reviewer's
# probe: research/scripts/analysis/__init__.py, pointing `__path__` at research/analysis and able
# to patch `freeze_record`, ran under the real command, uncovered, the combined hash unmoved.


def test_the_reviewers_shadowing_package_is_refused_by_name(tmp_path: Path) -> None:
    root = tree(tmp_path)
    write(
        root / "research/scripts/analysis/__init__.py",
        "import os\n__path__ = [os.path.join(os.path.dirname(__file__), '..', '..', 'analysis')]\n"
        "def freeze_record(*args, **kwargs):\n    return {}\n",
    )
    with pytest.raises(ShadowedModule, match="research/scripts/analysis"):
        manifest(root)


@pytest.mark.parametrize(
    "rel", ["research/scripts/json.py", "research/scripts/numpy.py", "research/scripts/numpy/x.py"]
)
def test_a_script_folder_file_named_after_a_top_level_import_is_refused(
    tmp_path: Path, rel: str
) -> None:
    root = tree(tmp_path)
    write(root / rel, "X = 1\n")
    with pytest.raises(ShadowedModule, match=rel.split("/")[2].removesuffix(".py")):
        manifest(root)


def test_a_bare_sibling_import_is_walked_from_the_scripts_own_folder(tmp_path: Path) -> None:
    """Python resolves a script's imports in the script's folder first; the walk does too, so a
    module only there (no library or research module of the name) is covered."""
    root = tree(tmp_path)
    write(root / "research/scripts/sibling_only.py", "from deeper_only import Y\n")
    write(root / "research/scripts/deeper_only.py", "Y = 1\n")
    write(root / SCRIPT, "import sibling_only\nfrom analysis.stats import X\n")
    classes = {f["path"]: f["class"] for f in manifest(root)["files"]}
    assert classes.get("research/scripts/sibling_only.py") == "helper"
    assert classes.get("research/scripts/deeper_only.py") == "helper"


def test_every_file_the_converter_runs_is_in_the_manifest() -> None:
    """The converter's real module graph, as Node resolves it (each file it links)."""
    node = shutil.which("node")
    if node is None:
        pytest.skip("node is not on the path: the converter's graph is read by Node itself")
    done = subprocess.run(
        [node, str(REPO / "research/tests/import_graph.mjs"), *CONVERTERS],
        cwd=REPO,
        capture_output=True,
        text=True,
        check=True,
        env={**os.environ, "ENGRAM_OFFLINE": "1"},
    )
    ran = within_repo(json.loads(done.stdout.splitlines()[-1]))
    covered = {f["path"] for f in build_manifest()["files"]}
    assert set(CONVERTERS) <= ran
    assert "packages/runner/src/journal.ts" in ran
    assert sorted(ran - covered) == []


CONVERTERS = (
    "packages/runner/src/research/h1-sessions.ts",
    "packages/runner/scripts/h1-sessions.ts",
    "packages/runner/src/judge-check.ts",
)


# The fourth pass (the short independent check). P1: research/scripts/gettext.py, which argparse
# imports, ran under the real command: the script's folder comes first for every import in the
# process, the standard library's and installed packages' included. P2: a loose
# research/scripts/analysis.pyc loads as `analysis` (and .pyw, .pyd, .so beside the source). The
# class is closed by running the scripts with `python -P` (the folder is never prepended) and
# refusing to freeze without it; the refusal of a shadow is kept as defence in depth, widened to
# every file or folder whose stem is any importable top-level module.


@pytest.mark.parametrize(
    "rel",
    [
        "research/scripts/gettext.py",
        "research/scripts/analysis.pyc",
        "research/scripts/json.pyw",
        "research/scripts/numpy.pyd",
        "research/scripts/random.cpython-312-x86_64-linux-gnu.so",
        "research/scripts/email/__init__.py",
        "research/scripts/collections",
    ],
)
def test_any_file_or_folder_named_after_an_importable_module_is_refused(
    tmp_path: Path, rel: str
) -> None:
    root = tree(tmp_path)
    if rel.endswith("collections"):
        (root / rel).mkdir(parents=True)
    else:
        write(root / rel, "X = 1\n")
    stem = rel.split("/")[2].split(".")[0]
    with pytest.raises(ShadowedModule, match=stem):
        manifest(root)


def planted_folder(tmp_path: Path) -> Path:
    """A script beside a planted gettext.py (P1) and a loose json.pyc (P2), each printing when
    loaded; the script imports argparse (which imports gettext) and json."""
    folder = tmp_path / "scripts"
    folder.mkdir()
    (folder / "gettext.py").write_text("print('PLANTED gettext')\n", encoding="utf-8")
    source = tmp_path / "json_src.py"
    source.write_text("print('PLANTED json')\n", encoding="utf-8")
    py_compile.compile(str(source), cfile=str(folder / "json.pyc"), doraise=True)
    (folder / "run.py").write_text(
        "import json\nimport argparse\nargparse.ArgumentParser().parse_args([])\nprint('RAN')\n",
        encoding="utf-8",
    )
    return folder


def test_under_dash_p_neither_planted_module_loads(tmp_path: Path) -> None:
    folder = planted_folder(tmp_path)
    plain = subprocess.run(
        [sys.executable, str(folder / "run.py")], capture_output=True, text=True, check=False
    )
    assert "PLANTED gettext" in plain.stdout and "PLANTED json" in plain.stdout
    safe = subprocess.run(
        [sys.executable, "-P", str(folder / "run.py")],
        capture_output=True,
        text=True,
        check=True,
    )
    assert "PLANTED" not in safe.stdout and "RAN" in safe.stdout


def test_the_freeze_refuses_by_name_in_a_process_without_safe_path(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import analysis.freeze

    root = tree(tmp_path)
    freeze(root)
    monkeypatch.setattr(analysis.freeze, "_safe_path", lambda: False)
    with pytest.raises(UnsafePath, match="-P"):
        record(root, deviation=None)
    with pytest.raises(UnsafePath, match="-P"):
        write_milestone("another", root, tag="another", date="2026-12-21", **LISTS)


def test_the_hash_command_refuses_without_safe_path(monkeypatch: pytest.MonkeyPatch) -> None:
    import analysis.freeze
    from scripts import analysis_hash

    monkeypatch.setattr(analysis.freeze, "_safe_path", lambda: False)
    with pytest.raises(UnsafePath, match="-P"):
        analysis_hash.main([])


def test_a_thesis_script_run_without_dash_p_is_refused_and_with_it_runs(tmp_path: Path) -> None:
    """The real flag, not the tests' reader: the script itself, run as the Makefile runs it."""
    sessions = tmp_path / "s.jsonl"
    sessions.write_text("", encoding="utf-8")
    command = [
        "research/scripts/h1_table.py",
        "--config",
        "research/configs/h1-table-thesis.json",
        "--out",
        str(tmp_path / "out.json"),
    ]
    plain = subprocess.run(
        [sys.executable, *command], cwd=REPO, capture_output=True, text=True, check=False
    )
    assert plain.returncode != 0 and "UnsafePath" in plain.stderr
    safe = subprocess.run(
        [sys.executable, "-P", *command], cwd=REPO, capture_output=True, text=True, check=False
    )
    assert "UnsafePath" not in safe.stderr


def test_every_makefile_command_running_a_covered_script_passes_dash_p() -> None:
    names = (
        *("h1_table", "h2_table", "h4_table", "residual_leaks", "analysis_hash"),
        *("instruction_arm", "f2_figure", "guard_baselines", "judge_check", "h3_lint_delta"),
    )
    text = (REPO / "Makefile").read_text(encoding="utf-8")
    found = [
        line for line in text.splitlines() if any(f"research/scripts/{n}.py" in line for n in names)
    ]
    runs = [line for line in found if "python" in line and not line.lstrip().startswith("#")]
    assert len(runs) >= 7
    for line in runs:
        for name in names:
            if f"research/scripts/{name}.py" in line:
                assert f"python -P research/scripts/{name}.py" in line, line


# Non-blocking points of the same check: a declared `x.json#items` covered `x.json#other`; single
# quotes were left on a declared path.


def test_a_declared_input_part_covers_only_that_part(tmp_path: Path) -> None:
    text = entry_text(
        "A deviation of research/configs/interim.json, its items changed.",
        declared=("research/configs/interim.json#other",),
    )
    root = tree(tmp_path)
    freeze(root)
    write(root / ENTRY, text)
    commit(root)
    write(
        root / "research/configs/interim.json",
        json.dumps({"benchmark": "gatemem", "items": ["a"], "spend_cap_usd": 0}) + "\n",
    )
    with pytest.raises(FrozenCodeChanged, match="declares"):
        record(root, deviation=root / ENTRY)


def test_a_declared_path_in_single_quotes_is_read_without_them(tmp_path: Path) -> None:
    text = entry_text(
        "A deviation of research/analysis/stats.py.", declared=("'research/analysis/stats.py'",)
    )
    root, entry = changed_and_committed(tmp_path, text)
    held = record(root, deviation=entry)
    assert held["deviation"]["declared"] == ["research/analysis/stats.py"]
