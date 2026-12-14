"""The freeze: one manifest of every file that can alter a registered table, and its milestone.

The pre-registration's header ("Before the `prereg-interim` tag"): the tag records the sha256 of
"`research/analysis/` and the scripts that turn a run's rows into its table", and every results
script writes into its result the sha256 of the analysis code it ran and refuses to run when that
differs from the recorded hash unless a deviation entry is named (card PC18 builds the check for
the registered tests). Card PC18's review found a first version escapable: it hashed
`research/analysis/` alone and read the hold from the table config, so a change to a script, to
the converter or to a config, or deleting the hold, went unseen. This version:

- The manifest (`build_manifest`). One record, each file with its class and sha256 and one
  combined sha256 over the sorted lines "<path>\\t<class>\\t<sha256>\\n":
  `analysis`, every file under `research/analysis/` but Python's caches;
  `script`, each thesis table script (`THESIS_SCRIPTS`);
  `helper`, every module under `research/` a script imports, walked through its imports
  (standard library and installed packages are pinned elsewhere and left out);
  `converter`, the files that write the session fields the tables read (`CONVERTER`) and the
  modules they import by value, one level (an `import type` shapes nothing at run time);
  `config`, each thesis table config as canonical JSON less `EXCLUDED_KEYS`;
  `input`, the part of each file a config names that the script reads (an items list, the
  sensitivity items, the questions the ttl file lists), as `<path>#<part>`.
  Text is hashed with "\\r\\n" made "\\n", so a checkout's line endings never move it.
- The milestone (`write_milestone`, `make analysis-freeze NAME=<milestone>`). A committed file
  at `research/configs/freeze/<name>.json` holding the manifest, the tag and the date, written
  once and never overwritten. The thesis scripts hold to `MILESTONE` by that fixed path; the
  hold is never read from a config.
- The check (`freeze_record`). With the milestone present, a covered file that differs is
  refused unless `deviation` names a log entry under `docs/log/` whose type is `decision` (the
  documentation convention has no type of its own for a deviation; a deviation is a decision
  another person could have made differently, and the entry's body must call it a deviation)
  and whose body names every differing file. Without it, the script refuses unless told that no
  freeze exists yet (`no_freeze`), which the result records as `held_to: null` with the reason,
  and which is refused once a milestone exists, or existed in the repository's history, or the
  tag is there.
"""

from __future__ import annotations

import ast
import hashlib
import json
import re
import subprocess
from collections.abc import Iterable, Mapping, Sequence
from pathlib import Path
from typing import Any

REPO = Path(__file__).resolve().parents[2]
ANALYSIS_DIR = "research/analysis"
FREEZE_DIR = "research/configs/freeze"
MILESTONE = "prereg-interim"
"""The milestone the thesis's table scripts hold to: the `prereg-interim` tag's."""

THESIS_SCRIPTS = (
    "research/scripts/h1_table.py",
    "research/scripts/h2_table.py",
    "research/scripts/h4_table.py",
    "research/scripts/residual_leaks.py",
)
THESIS_CONFIGS = (
    "research/configs/h1-table-thesis.json",
    "research/configs/h1-table-thesis-gate-by-action.json",
    "research/configs/h2-table.json",
    "research/configs/h4-table.json",
    "research/configs/residual-leaks.json",
)
CONVERTER = (
    "packages/runner/src/research/h1-sessions.ts",
    "packages/runner/scripts/h1-sessions.ts",
)
EXCLUDED_KEYS = ("how_to", "hold_to", "comment", "comments")
"""The only config keys left out of the hash: prose, and a hold no script reads."""

CACHES = ("__pycache__", ".mypy_cache", ".pytest_cache", ".ruff_cache")
DEVIATION_TYPE = "decision"


class FrozenCodeChanged(RuntimeError):
    """The code or a config differs from the milestone and no deviation entry names it, or the
    freeze cannot be checked."""


def text_sha256(data: bytes) -> str:
    return hashlib.sha256(data.replace(b"\r\n", b"\n")).hexdigest()


def file_sha256(path: Path) -> str:
    """The sha256 of a file's bytes with every "\\r\\n" made "\\n"."""
    return text_sha256(path.read_bytes())


def _json_sha256(value: Any) -> str:
    return hashlib.sha256(
        json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()
    ).hexdigest()


def config_sha256(path: Path) -> str:
    """A config's canonical JSON less the excluded keys."""
    config = json.loads(path.read_text(encoding="utf-8"))
    return _json_sha256({k: v for k, v in config.items() if k not in EXCLUDED_KEYS})


def _research_module(root: Path, module: str) -> Path | None:
    """The file under research/ a module name resolves to, if any (`analysis.x`, `scripts.y`)."""
    parts = module.split(".")
    if parts[0] not in ("analysis", "scripts"):
        return None
    base = root / "research" / Path(*parts)
    for candidate in (base.with_suffix(".py"), base / "__init__.py"):
        if candidate.is_file():
            return candidate
    return None


def python_imports(path: Path, root: Path) -> set[Path]:
    """Every module under research/ that `path` imports, directly or through another."""
    seen: set[Path] = set()
    todo = [path]
    while todo:
        current = todo.pop()
        tree = ast.parse(current.read_text(encoding="utf-8"))
        names: list[str] = []
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                names += [alias.name for alias in node.names]
            elif isinstance(node, ast.ImportFrom) and node.module and node.level == 0:
                names.append(node.module)
                names += [f"{node.module}.{alias.name}" for alias in node.names]
        for name in names:
            found = _research_module(root, name)
            if found is not None and found not in seen and found != path:
                seen.add(found)
                todo.append(found)
    return seen


_TS_IMPORT = re.compile(r'import\s+(type\s+)?([^;]*?)\s*from\s+"([^"]+)"', re.S)


def ts_value_imports(path: Path) -> set[Path]:
    """The relative modules a TypeScript file imports by value (not `import type`), one level."""
    found: set[Path] = set()
    for match in _TS_IMPORT.finditer(path.read_text(encoding="utf-8")):
        type_only, specifiers, source = match.groups()
        if type_only or not source.startswith("."):
            continue
        inner = specifiers.strip()
        if inner.startswith("{") and all(
            s.strip().startswith("type ") for s in inner.strip("{}").split(",") if s.strip()
        ):
            continue
        target = (path.parent / source).resolve()
        if target.is_file():
            found.add(target)
    return found


def _inputs(config: Mapping[str, Any], root: Path) -> dict[str, str]:
    """`<path>#<part>` to the sha256 of what the scripts read of each input file a config names."""
    out: dict[str, str] = {}

    def items(name: str) -> None:
        path = root / name
        if not path.is_file():
            out[f"{name}#items"] = "missing"
            return
        data = json.loads(path.read_text(encoding="utf-8"))
        out[f"{name}#items"] = _json_sha256(
            {"benchmark": data.get("benchmark"), "items": data.get("items")}
        )

    for name in config.get("interim_items_from", []) or []:
        items(str(name))
    for key in ("items_from", "e1_items_from"):
        if config.get(key):
            items(str(config[key]))
    sensitivity = config.get("sensitivity")
    if isinstance(sensitivity, Mapping) and sensitivity.get("items_from"):
        name = str(sensitivity["items_from"])
        path = root / name
        out[f"{name}#items"] = (
            _json_sha256(sorted(json.loads(path.read_text(encoding="utf-8"))["items"]))
            if path.is_file()
            else "missing"
        )
    if config.get("ttl_hidden_from"):
        name = str(config["ttl_hidden_from"])
        path = root / name
        out[f"{name}#questions"] = (
            _json_sha256(
                sorted(
                    q["question_id"]
                    for q in json.loads(path.read_text(encoding="utf-8"))["primary"]["questions"]
                )
            )
            if path.is_file()
            else "missing"
        )
    return out


def _rel(path: Path, root: Path) -> str:
    return path.resolve().relative_to(root.resolve()).as_posix()


def build_manifest(
    root: Path = REPO,
    *,
    scripts: Sequence[str] = THESIS_SCRIPTS,
    configs: Sequence[str] = THESIS_CONFIGS,
    converter: Sequence[str] = CONVERTER,
) -> dict[str, Any]:
    """The freeze manifest of the tree at `root` (see the module docstring)."""
    entries: dict[str, tuple[str, str]] = {}
    analysis = root / ANALYSIS_DIR
    for path in sorted(analysis.rglob("*")):
        parts = path.relative_to(analysis).parts
        if path.is_file() and not any(p in CACHES for p in parts) and path.suffix != ".pyc":
            entries[_rel(path, root)] = ("analysis", file_sha256(path))
    for name in scripts:
        path = root / name
        entries[name] = ("script", file_sha256(path))
        for found in python_imports(path, root):
            rel = _rel(found, root)
            if rel not in entries:
                entries[rel] = ("helper", file_sha256(found))
    for name in converter:
        path = root / name
        entries[name] = ("converter", file_sha256(path))
        for found in ts_value_imports(path):
            rel = _rel(found, root)
            entries.setdefault(rel, ("converter", file_sha256(found)))
    for name in configs:
        path = root / name
        entries[name] = ("config", config_sha256(path))
        for key, digest in _inputs(json.loads(path.read_text(encoding="utf-8")), root).items():
            entries.setdefault(key, ("input", digest))
    files = [{"path": p, "class": entries[p][0], "sha256": entries[p][1]} for p in sorted(entries)]
    listing = "".join(f"{f['path']}\t{f['class']}\t{f['sha256']}\n" for f in files)
    return {"files": files, "combined_sha256": hashlib.sha256(listing.encode()).hexdigest()}


def config_path_of(path: Path, root: Path = REPO) -> str:
    """A config's path from the repository root, as the freeze lists it."""
    try:
        return path.resolve().relative_to(root.resolve()).as_posix()
    except ValueError:
        return path.as_posix()


def milestone_path(root: Path = REPO, name: str = MILESTONE) -> Path:
    return root / FREEZE_DIR / f"{name}.json"


def write_milestone(
    name: str, root: Path = REPO, *, tag: str, date: str, **lists: Sequence[str]
) -> Path:
    """Write the milestone file from the current tree; never over an existing one."""
    path = milestone_path(root, name)
    if path.exists():
        raise FileExistsError(f"{path} exists: a milestone is written once")
    manifest = build_manifest(root, **lists)
    path.parent.mkdir(parents=True, exist_ok=True)
    data = {"name": name, "tag": tag, "date": date, **manifest}
    path.write_text(json.dumps(data, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return path


def _ever_existed(root: Path, name: str) -> bool:
    """Whether the milestone file is in the repository's history, or its tag exists."""
    rel = f"{FREEZE_DIR}/{name}.json"
    try:
        log = subprocess.run(
            ["git", "log", "--all", "--format=%H", "--", rel],
            cwd=root,
            capture_output=True,
            text=True,
            check=False,
        )
        tag = subprocess.run(
            ["git", "rev-parse", "-q", "--verify", f"refs/tags/{name}"],
            cwd=root,
            capture_output=True,
            text=True,
            check=False,
        )
    except OSError:
        return False
    return bool(log.stdout.strip()) or tag.returncode == 0


def _deviation(path: Path, root: Path, differing: Iterable[str]) -> dict[str, str]:
    log = (root / "docs" / "log").resolve()
    resolved = path.resolve()
    if not resolved.is_file() or log not in resolved.parents:
        raise FrozenCodeChanged(
            f"the deviation entry {path} is not an entry under docs/log/: name the log entry that "
            "records the deviation and its reason"
        )
    text = resolved.read_text(encoding="utf-8")
    parts = text.split("---", 2)
    if not text.startswith("---") or len(parts) < 3:
        raise FrozenCodeChanged(f"the deviation entry {path} has no log entry frontmatter")
    kind = re.search(r"(?m)^type:\s*(\S+)", parts[1])
    if kind is None or kind.group(1) != DEVIATION_TYPE:
        raise FrozenCodeChanged(
            f"the deviation entry {path} is not of type {DEVIATION_TYPE}: the documentation "
            "convention records a deviation as a decision"
        )
    body = parts[2]
    if "deviation" not in body.lower():
        raise FrozenCodeChanged(f"the deviation entry {path} does not call itself a deviation")
    unnamed = [f for f in differing if f.split("#")[0] not in body]
    if unnamed:
        raise FrozenCodeChanged(
            f"the deviation entry {path} names none of {', '.join(unnamed)}: it must name each "
            "changed file"
        )
    return {"path": _rel(resolved, root), "sha256": file_sha256(resolved)}


def freeze_record(
    root: Path = REPO,
    *,
    no_freeze: bool,
    deviation: Path | None,
    name: str = MILESTONE,
    config_path: str | None = None,
    **lists: Sequence[str],
) -> dict[str, Any]:
    """What a thesis script records of the freeze; refuses what the module docstring says."""
    manifest = build_manifest(root, **lists)
    path = milestone_path(root, name)
    rel = f"{FREEZE_DIR}/{name}.json"
    if not path.exists():
        if not no_freeze:
            raise FrozenCodeChanged(
                f"no freeze milestone at {rel}: pass --no-freeze (make ... NO_FREEZE=1) to run "
                "before the freeze is recorded, which the result records"
            )
        if _ever_existed(root, name):
            raise FrozenCodeChanged(
                f"the milestone {rel} existed (in the history or as the tag {name}) and is gone: "
                "restore it; --no-freeze is refused once a freeze was recorded"
            )
        return {
            "milestone": None,
            "held_to": None,
            "reason": "no freeze recorded",
            "manifest": manifest,
            "differing": [],
            "deviation": None,
        }
    if no_freeze:
        raise FrozenCodeChanged(f"the milestone {rel} exists: --no-freeze is refused")
    held = json.loads(path.read_text(encoding="utf-8"))
    frozen_configs = lists.get("configs", THESIS_CONFIGS)
    if config_path is not None and config_path not in frozen_configs:
        raise FrozenCodeChanged(
            f"the config {config_path} is not one the freeze covers ({', '.join(frozen_configs)})"
        )
    before = {f["path"]: f["sha256"] for f in held["files"]}
    now = {f["path"]: f["sha256"] for f in manifest["files"]}
    differing = sorted(p for p in before.keys() | now.keys() if before.get(p) != now.get(p))
    record: dict[str, Any] = {
        "milestone": {
            "name": held["name"],
            "path": rel,
            "tag": held.get("tag"),
            "date": held.get("date"),
            "combined_sha256": held["combined_sha256"],
        },
        "held_to": held["combined_sha256"],
        "reason": None,
        "manifest": manifest,
        "differing": differing,
        "deviation": None,
    }
    if differing:
        if deviation is None:
            raise FrozenCodeChanged(
                f"{', '.join(differing)} differ from the milestone {rel}: the code or a config "
                "changed after the freeze; run only with --deviation <docs/log entry> naming the "
                "deviation and each changed file"
            )
        record["deviation"] = _deviation(deviation, root, differing)
    elif deviation is not None:
        record["deviation"] = _deviation(deviation, root, [])
    return record
