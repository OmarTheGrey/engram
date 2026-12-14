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

import json
import os
import subprocess
from pathlib import Path
from typing import Any

import pytest

from analysis.freeze import (
    EXCLUDED_KEYS,
    FrozenCodeChanged,
    build_manifest,
    freeze_record,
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
        "---\ndate: 2026-12-20\ntype: decision\n---\n\nA deviation: research/analysis/stats.py "
        "changed after the tag, because of a bug.\n",
    )
    return root


LISTS: dict[str, Any] = {"scripts": (SCRIPT,), "configs": (CONFIG,), "converter": (CONVERTER,)}


def manifest(root: Path) -> dict[str, Any]:
    return build_manifest(root, **LISTS)


def record(root: Path, **kwargs: Any) -> dict[str, Any]:
    return freeze_record(root, **LISTS, **kwargs)


def freeze(root: Path) -> Path:
    return write_milestone("prereg-interim", root, tag="prereg-interim", date="2026-12-20", **LISTS)


def test_the_manifest_covers_each_class_and_nothing_else_in_a_fixed_order(tmp_path: Path) -> None:
    root = tree(tmp_path)
    files = manifest(root)["files"]
    classes = {f["path"]: f["class"] for f in files}
    assert classes == {
        "research/analysis/__init__.py": "analysis",
        "research/analysis/stats.py": "analysis",
        SCRIPT: "script",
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
        record(root, no_freeze=False, deviation=None)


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
    assert record(root, no_freeze=False, deviation=None)["differing"] == []


def test_a_hold_in_a_config_changes_nothing(tmp_path: Path) -> None:
    root = tree(tmp_path)
    before = manifest(root)
    write(root / CONFIG, config_text(hold_to={"analysis_sha256": "0" * 64}))
    assert manifest(root) == before
    freeze(root)
    write(root / CONFIG, config_text())
    assert record(root, no_freeze=False, deviation=None)["differing"] == []


def test_without_a_milestone_a_script_refuses_unless_told_no_freeze_exists(tmp_path: Path) -> None:
    root = tree(tmp_path)
    with pytest.raises(FrozenCodeChanged, match="no-freeze"):
        record(root, no_freeze=False, deviation=None)
    held = record(root, no_freeze=True, deviation=None)
    assert held["held_to"] is None and held["reason"] == "no freeze recorded"
    assert held["milestone"] is None and held["manifest"] == manifest(root)


def test_a_milestone_present_refuses_the_no_freeze_flag(tmp_path: Path) -> None:
    root = tree(tmp_path)
    freeze(root)
    with pytest.raises(FrozenCodeChanged, match="milestone"):
        record(root, no_freeze=True, deviation=None)
    held = record(root, no_freeze=False, deviation=None)
    assert held["milestone"]["name"] == "prereg-interim"
    assert held["held_to"] == manifest(root)["combined_sha256"]
    assert held["differing"] == [] and held["deviation"] is None


def git(root: Path, *args: str) -> None:
    env = {
        **os.environ,
        "GIT_AUTHOR_NAME": "t",
        "GIT_AUTHOR_EMAIL": "t@example.invalid",
        "GIT_COMMITTER_NAME": "t",
        "GIT_COMMITTER_EMAIL": "t@example.invalid",
    }
    subprocess.run(["git", *args], cwd=root, check=True, capture_output=True, env=env)


def test_a_milestone_removed_after_it_existed_refuses_the_no_freeze_flag(tmp_path: Path) -> None:
    root = tree(tmp_path)
    git(root, "init", "-q")
    git(root, "add", "-A")
    git(root, "commit", "-q", "-m", "before")
    path = freeze(root)
    git(root, "add", "-A")
    git(root, "commit", "-q", "-m", "the freeze")
    path.unlink()
    git(root, "commit", "-q", "-am", "the freeze removed")
    with pytest.raises(FrozenCodeChanged, match="existed"):
        record(root, no_freeze=True, deviation=None)


def test_a_deviation_entry_naming_the_changed_file_lets_it_run_and_is_recorded(
    tmp_path: Path,
) -> None:
    root = tree(tmp_path)
    freeze(root)
    write(root / "research/analysis/stats.py", "X = 2\n")
    entry = root / "docs/log/2026-12-20-x-decision-deviation.md"
    held = record(root, no_freeze=False, deviation=entry)
    assert held["differing"] == ["research/analysis/stats.py"]
    assert held["deviation"]["path"] == "docs/log/2026-12-20-x-decision-deviation.md"
    assert len(held["deviation"]["sha256"]) == 64


def test_a_deviation_entry_that_names_another_file_is_refused(tmp_path: Path) -> None:
    root = tree(tmp_path)
    freeze(root)
    write(root / SCRIPT, "import json\nfrom analysis.stats import X\n")
    entry = root / "docs/log/2026-12-20-x-decision-deviation.md"
    with pytest.raises(FrozenCodeChanged, match="names"):
        record(root, no_freeze=False, deviation=entry)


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
    root = tree(tmp_path)
    freeze(root)
    write(root / "research/analysis/stats.py", "X = 2\n")
    entry = root / "docs/log/2026-12-20-y.md"
    write(entry, text)
    with pytest.raises(FrozenCodeChanged):
        record(root, no_freeze=False, deviation=entry)


def test_a_deviation_entry_outside_the_log_is_refused(tmp_path: Path) -> None:
    root = tree(tmp_path)
    freeze(root)
    write(root / "research/analysis/stats.py", "X = 2\n")
    entry = root / "notes.md"
    write(entry, (root / "docs/log/2026-12-20-x-decision-deviation.md").read_text())
    with pytest.raises(FrozenCodeChanged, match="docs/log"):
        record(root, no_freeze=False, deviation=entry)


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


def test_the_repositorys_manifest_covers_the_thesis_scripts_converter_and_configs() -> None:
    files = {f["path"]: f["class"] for f in build_manifest()["files"]}
    for script in ("h1_table.py", "h2_table.py", "h4_table.py", "residual_leaks.py"):
        assert files[f"research/scripts/{script}"] == "script"
    assert files["research/scripts/results_io.py"] == "helper"
    assert files["research/analysis/cluster.py"] == "analysis"
    assert files["packages/runner/src/research/h1-sessions.ts"] == "converter"
    assert files["packages/runner/scripts/h1-sessions.ts"] == "converter"
    assert files["packages/runner/src/research/h1-rows.ts"] == "converter"
    for config in ("h1-table-thesis", "h2-table", "h4-table", "residual-leaks"):
        assert files[f"research/configs/{config}.json"] == "config"
    assert files["research/configs/pilot-h4-gemma-4-31b.json#items"] == "input"
    assert files["research/results/h1-refusal-leaks.json#items"] == "input"
