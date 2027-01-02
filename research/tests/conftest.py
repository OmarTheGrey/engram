"""Shared fixtures of the research tests.

The thesis table scripts run as `python -P research/scripts/<x>.py` (card PC18's fourth pass),
and the freeze refuses to run in a process without `sys.flags.safe_path`. The test process is
started by pytest without it, so every test sees the flag reader `analysis.freeze._safe_path`
report it set; the tests of the refusal set it back, and research/tests/test_freeze.py runs the
scripts themselves under `-P` in subprocesses, as the Makefile does.

Card GV59t: the repository's own freeze manifest is built once while its files stay as they are
(`_manifest_once`), and each test file has a temporary folder of its own, removed when it ends
(`_own_temporary_folder`).
"""

from __future__ import annotations

import copy
import os
import re
import shutil
import sys
import tempfile
import time
from collections.abc import Iterator, Sequence
from pathlib import Path
from typing import Any

import pytest

import analysis.freeze

REPO = Path(__file__).resolve().parents[2]


@pytest.fixture(autouse=True)
def _freeze_sees_safe_path(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(analysis.freeze, "_safe_path", lambda: True, raising=False)


# The manifest of the repository itself. Building it walks the imports of every thesis script and
# of the converter, some seconds of processor time, and about a hundred tests ask for it, through
# the thesis scripts they run in this process. It is built again whenever a file it lists, or a
# name in the folders it lists from, is no longer what it was. A manifest of any other tree is
# built every time, and so is the one a script run in a process of its own takes.

_built: dict[tuple[Any, ...], tuple[tuple[Any, ...], dict[str, Any]]] = {}
_build_manifest = analysis.freeze.build_manifest


def _state(manifest: dict[str, Any]) -> tuple[Any, ...]:
    """What the files a manifest lists, and the folders its scripts and modules lie in, are now."""
    paths = sorted({str(f["path"]).split("#")[0] for f in manifest["files"]})
    stats = []
    for name in paths:
        try:
            found = os.stat(REPO / name)
            stats.append((name, found.st_mtime_ns, found.st_size))
        except FileNotFoundError:
            stats.append((name, 0, -1))
    folders = tuple(
        tuple(sorted(os.listdir(REPO / "research" / folder))) for folder in ("analysis", "scripts")
    )
    return (tuple(stats), folders)


def _manifest_once(root: Path = analysis.freeze.REPO, **lists: Sequence[str]) -> dict[str, Any]:
    if Path(root).resolve() != REPO:
        return _build_manifest(root, **lists)
    asked = (tuple(sys.path), *((name, tuple(lists[name])) for name in sorted(lists)))
    known = _built.get(asked)
    if known is None or known[0] != _state(known[1]):
        manifest = _build_manifest(root, **lists)
        known = (_state(manifest), manifest)
        _built[asked] = known
    return copy.deepcopy(known[1])


# Here, before any test module imports the name; `freeze_record` and the scripts find it there too.
analysis.freeze.build_manifest = _manifest_once


# What a tool a test starts may leave in the temporary folder by itself.
_NOT_A_TESTS = re.compile(r"node-compile-cache|engram-tests")
_TMP_VARS = ("TMPDIR", "TEMP", "TMP")


def remove_folder(path: Path, tries: int = 40) -> None:
    """Removes a folder; on Windows a process that has just ended may hold a file a moment more."""
    for left in reversed(range(tries)):
        try:
            shutil.rmtree(path)
            return
        except FileNotFoundError:
            return
        except OSError:
            if left == 0:
                raise
            time.sleep(0.25)


@pytest.fixture(scope="session", autouse=True)
def _pytests_own_folder(tmp_path_factory: pytest.TempPathFactory) -> None:
    """Where tmp_path's folders lie is settled before any file has a temporary folder of its own."""
    tmp_path_factory.getbasetemp()


@pytest.fixture(scope="module", autouse=True)
def _own_temporary_folder(_pytests_own_folder: None) -> Iterator[None]:
    """A temporary folder for this test file alone, which every process it starts finds too. What
    is left in it when the file ends was made by a test or a script that did not remove it, and
    fails the file by name; the folder is removed all the same."""
    saved = {name: os.environ.get(name) for name in _TMP_VARS}
    folder = Path(tempfile.mkdtemp(prefix="engram-pytest-"))
    for name in _TMP_VARS:
        os.environ[name] = str(folder)
    tempfile.tempdir = None
    yield
    for name, value in saved.items():
        if value is None:
            os.environ.pop(name, None)
        else:
            os.environ[name] = value
    tempfile.tempdir = None
    left = sorted(n for n in os.listdir(folder) if not _NOT_A_TESTS.fullmatch(n))
    remove_folder(folder)
    if left:
        pytest.fail(
            f"this test file left {len(left)} in the temporary folder: {', '.join(left[:10])}",
            pytrace=False,
        )
