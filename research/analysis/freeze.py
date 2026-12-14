"""The hash the freeze rests on: the analysis code a results script ran (card PC18).

The pre-registration ("Before the `prereg-interim` tag", card PC13's third pass): the hash taken
at the `prereg-interim` tag covers `research/analysis/`; each arm's own analysis code is fixed by
its card before that arm's first call, its hash recorded then; and every results script writes
into its result the sha256 of the analysis code it ran, and refuses to run when that differs from
the recorded hash unless a deviation entry is named. Card PC18 builds the check for the
registered tests (H1, H2 and H4, and E8 beside H1).

- `analysis_hash` is the sha256 of `research/analysis/`: every file under it but Python's
  caches, each hashed with its line endings made "\\n" (so a checkout's line endings never move
  it), and the directory's hash the sha256 of the sorted lines "<path>\\t<sha256>\\n". It is what
  `make analysis-hash` prints for the tag's `milestone` entry to record.
- `code_record` is what a script writes into its result: that hash with every file's, the
  script's own sha256, the hash it was held to, whether they match, and the deviation entry
  named, if any. Given a recorded hash (`hold_to`: `analysis_sha256`, optionally
  `script_sha256`, and `recorded_in`, the entry that recorded it), it refuses
  (`FrozenCodeChanged`) when the code differs, unless `deviation` names an entry under
  `docs/log/`, whose path and sha256 it then records.

This file is itself under `research/analysis/`, so the check is covered by the hash it checks.
"""

from __future__ import annotations

import hashlib
import json
from collections.abc import Mapping
from pathlib import Path
from typing import Any

REPO = Path(__file__).resolve().parents[2]
ANALYSIS = REPO / "research" / "analysis"
CACHES = ("__pycache__", ".mypy_cache", ".pytest_cache", ".ruff_cache")


class FrozenCodeChanged(RuntimeError):
    """The analysis code differs from the hash a script was held to, and no deviation is named."""


def file_sha256(path: Path) -> str:
    """The sha256 of a file's bytes with every "\\r\\n" made "\\n"."""
    return hashlib.sha256(path.read_bytes().replace(b"\r\n", b"\n")).hexdigest()


def analysis_hash(root: Path = ANALYSIS) -> dict[str, Any]:
    """The sha256 of the analysis directory and of each file in it (see the module docstring)."""
    files: dict[str, str] = {}
    for path in sorted(root.rglob("*")):
        if not path.is_file():
            continue
        rel = path.relative_to(root)
        if any(part in CACHES for part in rel.parts) or path.suffix == ".pyc":
            continue
        files[rel.as_posix()] = file_sha256(path)
    if not files:
        raise ValueError(f"{root} holds no file to hash")
    listing = "".join(f"{name}\t{digest}\n" for name, digest in sorted(files.items()))
    return {"sha256": hashlib.sha256(listing.encode("utf-8")).hexdigest(), "files": files}


def _relative(path: Path, repo: Path) -> str:
    try:
        return path.resolve().relative_to(repo.resolve()).as_posix()
    except ValueError:
        return path.as_posix()


def load_hold(value: object, repo: Path = REPO) -> dict[str, Any] | None:
    """A config's `hold_to`: absent, an object, or the path of a JSON file holding one."""
    if value is None:
        return None
    if isinstance(value, str):
        value = json.loads((repo / value).read_text(encoding="utf-8"))
    if not isinstance(value, Mapping) or not isinstance(value.get("analysis_sha256"), str):
        raise ValueError("hold_to names an analysis_sha256 to hold the code to")
    return dict(value)


def _deviation(path: Path, repo: Path) -> dict[str, str]:
    log = (repo / "docs" / "log").resolve()
    resolved = path.resolve()
    if not resolved.is_file() or log not in resolved.parents:
        raise FrozenCodeChanged(
            f"the deviation entry {path} is not an entry under docs/log/: name the log entry that "
            "records the deviation and its reason"
        )
    text = resolved.read_text(encoding="utf-8")
    if not text.startswith("---") or "\ntype:" not in text:
        raise FrozenCodeChanged(f"the deviation entry {path} has no log entry frontmatter")
    return {"path": _relative(resolved, repo), "sha256": file_sha256(resolved)}


def code_record(
    script: Path,
    *,
    hold_to: Mapping[str, Any] | None,
    deviation: Path | None,
    root: Path = ANALYSIS,
    repo: Path = REPO,
) -> dict[str, Any]:
    """What a results script records of the code it ran; refuses changed code held to a hash."""
    analysis = analysis_hash(root)
    script_part = {"path": _relative(script, repo), "sha256": file_sha256(script)}
    record: dict[str, Any] = {
        "analysis": analysis,
        "script": script_part,
        "held_to": None if hold_to is None else dict(hold_to),
        "matches": None,
        "deviation": None,
    }
    if hold_to is not None:
        differs = []
        if analysis["sha256"] != hold_to["analysis_sha256"]:
            differs.append(
                f"research/analysis/ hashes to {analysis['sha256']}, not the recorded "
                f"{hold_to['analysis_sha256']}"
            )
        expected_script = hold_to.get("script_sha256")
        if expected_script is not None and script_part["sha256"] != expected_script:
            differs.append(
                f"the script {script_part['path']} hashes to {script_part['sha256']}, not the "
                f"recorded {expected_script}"
            )
        record["matches"] = not differs
        if differs and deviation is None:
            where = hold_to.get("recorded_in", "the record")
            raise FrozenCodeChanged(
                "; ".join(differs)
                + f" (recorded in {where}): the analysis code changed after its hash was taken; "
                "run it only with --deviation <docs/log entry> naming the deviation and its reason"
            )
    if deviation is not None:
        record["deviation"] = _deviation(deviation, repo)
    return record
