"""The thesis tables' shared reading of their configs and of the partner's result (card PC18).

- `check_keys`: a thesis table config names only the keys its script reads, and the prose keys
  the freeze leaves out (`analysis.freeze.EXCLUDED_KEYS`); any other key is refused, so a number
  typed into a config (a partner's p-value, say) cannot be read by mistake or hand.
- `read_partner`: Holm over H1, H2 and H4 needs the other registered test's p-value. AGENTS.md
  rule 9 says no number is real unless a script regenerates it, so the value is never typed into a
  config: it is read from the other table's committed result file, at a fixed key path, after the
  file's sha256 is checked against its row in `research/results/MANIFEST.md` (or against a sha256
  the config names for a file not yet in the MANIFEST). The partner must be held to the freeze
  this run is held to (card PC18's re-review, finding 4): its result's `freeze.held_to` must equal
  this run's, so a partner written before a milestone is refused once one exists, and
  with a milestone its record of the milestone file's sha256 must equal this run's. With no freeze
  taken (card PC21) nothing else ties the two, so the partner must have run the same analysis as
  this run, by its sha256 (`analysis_sha256`), or it is stale and is rerun. The partner's
  own record keeps the rule this run keeps (card PC18's third pass): files differing from the
  milestone need a deviation, and a recorded deviation must be a committed entry here, unchanged,
  declaring and naming each of them; such a partner is read, its deviation recorded beside the
  p-value. A file that
  does not exist yet gives no p-value, and the decision waits. Each table computes its own p-value
  without the other's; only the Holm step reads the partner, and the result records what it read:
  the value, the partner file's sha256, its hold, its milestone file's sha256 and its deviation.
"""

from __future__ import annotations

import hashlib
import json
from collections.abc import Iterable, Mapping
from pathlib import Path
from typing import Any

from analysis.freeze import EXCLUDED_KEYS, REPO, FrozenCodeChanged, check_deviation

MANIFEST = "research/results/MANIFEST.md"


def check_keys(config: Mapping[str, Any], allowed: Iterable[str], what: str) -> None:
    """Refuse a key the script does not read (prose keys aside)."""
    known = set(allowed) | set(EXCLUDED_KEYS)
    unknown = sorted(k for k in config if k not in known)
    if unknown:
        raise ValueError(
            f"unknown key {', '.join(repr(k) for k in unknown)} in {what}'s config: a thesis "
            "config names only what its script reads; a partner's p-value is read from its "
            "result file, never typed in"
        )


def manifest_sha256(file: str, root: Path = REPO) -> str | None:
    """The sha256 the results MANIFEST records for `file`, or None."""
    path = root / MANIFEST
    if not path.is_file():
        return None
    for line in path.read_text(encoding="utf-8").splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) >= 5 and cells[0] == file:
            return cells[4]
    return None


def _at(data: Any, key: str) -> Any:
    for part in key.split("."):
        if not isinstance(data, Mapping) or part not in data:
            raise ValueError(f"the partner result has no {key}")
        data = data[part]
    return data


def _check_partner_record(file: str, freeze: Mapping[str, Any], root: Path) -> None:
    """The rule this run keeps, applied to the partner's own freeze record (card PC18's third
    pass): it lists the files that differed from the milestone; any differing needs a deviation;
    and a recorded deviation is an entry here, committed and unchanged since the partner read it,
    declaring and naming each of the partner's differing files."""
    differing = freeze.get("differing")
    if not isinstance(differing, list) or not all(isinstance(d, str) for d in differing):
        raise ValueError(f"{file}'s freeze record lists no differing files (`differing`)")
    deviation = freeze.get("deviation")
    if deviation is None:
        if differing:
            raise ValueError(
                f"{file} ran with {', '.join(differing)} differing from the milestone and no "
                "deviation: this run would be refused so, and so is its partner"
            )
        return
    if not isinstance(deviation, Mapping) or not isinstance(deviation.get("path"), str):
        raise ValueError(f"{file}'s deviation record names no entry")
    try:
        checked = check_deviation(root / deviation["path"], root, differing)
    except FrozenCodeChanged as error:
        raise ValueError(f"{file}'s deviation entry: {error}") from error
    if checked["sha256"] != deviation.get("sha256"):
        raise ValueError(
            f"{file}'s deviation entry {deviation['path']} changed since the partner ran "
            f"({checked['sha256']}, not {deviation.get('sha256')})"
        )


def _milestone_file(freeze: Mapping[str, Any]) -> Any:
    milestone = freeze.get("milestone")
    return milestone.get("file_sha256") if isinstance(milestone, Mapping) else None


def check_same_analysis(
    file: str, freeze: Any, held: Mapping[str, Any], what: str, root: Path = REPO
) -> Mapping[str, Any]:
    """The freeze record of another result this run reads `what` from, checked against this run's:
    held to the same milestone, or, with none, made by the same analysis (card PC21). A table's
    p-value, and the table a figure is drawn from, are read only so."""
    if not isinstance(freeze, Mapping) or "held_to" not in freeze:
        raise ValueError(
            f"{file} records no freeze: {what} is read only from a result that "
            "records the freeze it was held to"
        )
    ours = held.get("held_to")
    if freeze["held_to"] != ours:
        raise ValueError(
            f"{file} was held to {freeze['held_to']!r}, this run to {ours!r}: {what} is read only "
            "from a result held to this run's milestone (rerun it by its script under the freeze)"
        )
    ran = freeze.get("analysis_sha256")
    if ours is None and (ran is None or ran != held.get("analysis_sha256")):
        raise ValueError(
            f"{file} ran the analysis {ran!r}, this run {held.get('analysis_sha256')!r}: no freeze "
            "was taken, so the two are read together only when they ran the same analysis; rerun "
            "it by its script"
        )
    theirs_file = _milestone_file(freeze)
    if ours is not None and theirs_file != _milestone_file(held):
        raise ValueError(
            f"{file} records the milestone file's sha256 as {theirs_file!r}, not this run's "
            f"{_milestone_file(held)!r}: the two were held to different milestone files"
        )
    _check_partner_record(file, freeze, root)
    return freeze


def read_partner(
    spec: Mapping[str, Any] | None,
    *,
    hypothesis: str,
    key: str,
    held: Mapping[str, Any],
    root: Path = REPO,
) -> dict[str, Any]:
    """The partner's p-value from its committed result (see the module docstring); `held` is
    this run's freeze record (`analysis.freeze.freeze_record`)."""
    absent = {"p": None, "sha256": None, "held_to": None, "milestone_file_sha256": None}
    absent["analysis_sha256"] = None
    if spec is None:
        return {"hypothesis": hypothesis, "file": None, "key": key, **absent, "deviation": None}
    file = str(spec["file"])
    path = root / file
    if not path.is_file():
        return {"hypothesis": hypothesis, "file": file, "key": key, **absent, "deviation": None}
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    expected = spec.get("sha256") or manifest_sha256(file, root)
    if expected is None:
        raise ValueError(
            f"{file} has no row in {MANIFEST} and the config names no sha256 for it: "
            f"{hypothesis}'s p-value is read only from a registered result"
        )
    if digest != expected:
        raise ValueError(
            f"{file}'s sha256 {digest} is not the recorded {expected}: the partner's result was "
            "edited or is stale; regenerate it by its script"
        )
    data = json.loads(path.read_text(encoding="utf-8"))
    if data.get("statistics") != "thesis":
        raise ValueError(f"{file} is not a thesis table (statistics: thesis)")
    freeze = check_same_analysis(file, data.get("freeze"), held, f"{hypothesis}'s p-value", root)
    p = _at(data, key)
    if isinstance(p, bool) or not isinstance(p, int | float) or not 0.0 <= float(p) <= 1.0:
        raise ValueError(f"{file}'s {key} is {p!r}, not a p-value")
    return {
        "hypothesis": hypothesis,
        "file": file,
        "key": key,
        "p": float(p),
        "sha256": digest,
        "held_to": freeze["held_to"],
        "milestone_file_sha256": _milestone_file(freeze),
        "analysis_sha256": freeze.get("analysis_sha256"),
        "deviation": freeze.get("deviation"),
    }
