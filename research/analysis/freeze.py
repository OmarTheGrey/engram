"""The freeze: one manifest of every file that can alter a registered table, and its milestone.

Since card PC21 (the lead's word of 2027-01-02, "we're skipping the freeze") no milestone
precedes the interim runs: a table script needs no milestone and no flag, and its result says
plainly that no freeze was taken, with the sha256 of the analysis it ran and the commit that
dates it. The freeze itself is kept for the `prereg-v1` tag, and once a milestone is recorded the
scripts hold to it as before.

The pre-registration's header ("Before the `prereg-interim` tag"): the tag was to record the
sha256 of "`research/analysis/` and the scripts that turn a run's rows into its table", and every
results
script writes into its result the sha256 of the analysis code it ran and refuses to run when that
differs from the recorded hash unless a deviation entry is named (card PC18 builds the check for
the registered tests). Card PC18's first review found a version escapable: it hashed
`research/analysis/` alone and read the hold from the table config. Its re-review found the next
one escapable too: the milestone was trusted as written (rewrite a file's hash in it and the
check passed), files that run were outside the manifest (a package's `__init__.py`, an import of
an import, a workspace package), and a deviation entry was matched by substring, uncommitted.
This version:

- The manifest (`build_manifest`). One record, each file with its class and sha256 and one
  combined sha256 over the sorted lines "<path>\\t<class>\\t<sha256>\\n":
  `analysis`, every file under `research/analysis/` but Python's caches;
  `script`, each thesis table script (`THESIS_SCRIPTS`);
  `helper`, every module under `research/` that a script or an analysis module imports, walked
  through its imports, absolute and relative, and every parent package `__init__.py` of a
  covered module (Python runs it on the import); the standard library and installed packages
  are pinned by `uv.lock` and left out;
  `converter`, the files that write the session fields the tables read (`CONVERTER`) and every
  workspace file they import by value, walked transitively: relative imports, re-exports,
  side-effect and literal dynamic imports, and workspace package imports (`@engram/bench`)
  resolved through the package's `exports` to its source files; an `import type` or `export
  type` shapes nothing at run time and is left out; installed packages are pinned by
  `pnpm-lock.yaml` and left out;
  `config`, each thesis table config as canonical JSON less `EXCLUDED_KEYS`;
  `input`, the part of each file a config names that the script reads (an items list, the
  sensitivity items, the questions the ttl file lists, the judge check's draw and second judge in
  its runner config, the C4 walk's figures E1 states as its bias, the saved listing's entries F2
  reads parameters from), as `<path>#<part>`.
  Text is hashed with "\\r\\n" made "\\n", so a checkout's line endings never move it.
  research/tests/test_freeze.py builds the real import graph of every thesis script (Python's
  own `sys.modules`, the script run as the Makefile runs it) and of the converter (Node's own
  resolver) and fails on a reached file outside the manifest.
- The path (card PC18's fourth pass). Run as `python research/scripts/x.py`, Python puts that
  folder first for every import in the process, a library's own included (argparse imports
  gettext; a loose `.pyc` loads too). Every make target runs the covered scripts with `python -P`,
  which never puts it there, and `freeze_record`, `write_milestone` and the hash command refuse by
  name without `sys.flags.safe_path` (`UnsafePath`). In depth, any file or folder in a covered
  script's folder whose stem is an importable top-level module is refused (`ShadowedModule`).
- The milestone (`write_milestone`, `make analysis-freeze NAME=<milestone>`). A committed file
  at `research/configs/freeze/<name>.json` holding the manifest, the tag and the date, written
  once and never overwritten, named as the tag it is taken for: `prereg-vN`, N from 1 (the
  registration tags its versions so), or `prereg-interim`. No other name is written, and any other
  `.json` in that folder is refused, so a freeze under a name no script reads cannot pass for none.
  The thesis scripts hold to the recorded milestone with the highest N, `prereg-interim` below them
  all; the hold is never read from a config.
- The check (`freeze_record`). The milestone is checked before it is trusted: its files must give
  its own combined sha256, and once the tag exists (`refs/tags/<name>`, and the tag the file
  names) its bytes, line endings aside, must equal the copy in the tag's tree. Every result
  records the milestone file's sha256 and the tags checked. Then a covered file that differs is
  refused unless `deviation` names a committed log entry under `docs/log/` (tracked and unchanged
  against HEAD) whose type is `decision` (the documentation convention has no type of its own
  for a deviation; a deviation is a decision another person could have made differently, and the
  entry's body must call it a deviation) and whose body names every differing file as a whole
  path.
- No milestone (card PC21). With none recorded the script runs, and the result records
  `milestone` and `held_to` null with the reason. It is refused once a milestone existed in the
  repository's history or its tag is there (`freeze_recorded`), so a freeze taken is never dropped
  by deleting its file; a shallow clone, or a tree with no history, cannot know that, and its
  result says so instead. Either way the result decides nothing (`settle`): `decides` is false, the
  top-level key `EXPLORATORY` says why, and what the numbers would read under the registered rule
  stands in `exploratory_reading`, in words that are no verdict. So a paid run made before
  `prereg-v1` is never read as a registered test. Every result, held or not, gives
  `analysis_sha256`, the manifest's combined sha256, and `commit`: the last commit that changed,
  added or deleted a covered file, which dates the analysis and stays the same under later commits
  that touch none of it, with the covered files that differed from HEAD when it ran.
"""

from __future__ import annotations

import ast
import hashlib
import importlib.machinery
import json
import re
import subprocess
import sys
from collections.abc import Iterable, Mapping, Sequence
from pathlib import Path
from typing import Any

REPO = Path(__file__).resolve().parents[2]
ANALYSIS_DIR = "research/analysis"
RESEARCH_DIR = "research"
FREEZE_DIR = "research/configs/freeze"
MILESTONE_NAME = re.compile(r"prereg-(?:interim|v([1-9][0-9]*))")
"""The names a milestone may have: the tag it is taken for. `prereg-v1` is the tag before the first
paid call and a later version is `prereg-vN`; `prereg-v0` is older than the freeze, and
`prereg-interim`, dropped by card PC21, is held to only if it is ever recorded."""
EXPLORATORY = "exploratory_no_freeze"
"""The top-level key of every result held to no milestone; its value says why (`settle`)."""
_READS = {
    "supported": "the rule would be met",
    "not supported": "the rule would not be met",
    "undecided": "the rule would be left open",
}

THESIS_SCRIPTS = (
    "research/scripts/h1_table.py",
    "research/scripts/h2_table.py",
    "research/scripts/h4_table.py",
    "research/scripts/residual_leaks.py",
    "research/scripts/judge_check.py",
    # Card PC14: E1's own analysis code, fixed by the milestone before E1's first interim call.
    "research/scripts/instruction_arm.py",
    "research/scripts/f2_figure.py",
    "research/scripts/guard_baselines.py",
    # Card PC21: H3's interim and pilot runs end in this table.
    "research/scripts/h3_lint_delta.py",
)
THESIS_CONFIGS = (
    "research/configs/h1-table-thesis.json",
    "research/configs/h1-table-thesis-gate-by-action.json",
    "research/configs/h2-table.json",
    "research/configs/h4-table.json",
    "research/configs/residual-leaks.json",
    "research/configs/judge-check-table.json",
    "research/configs/judge-check-table-fixture.json",
    "research/configs/instruction-arm.json",
    "research/configs/f2-figure.json",
    "research/configs/guard-baselines.json",
    "research/configs/guard-baselines-fixture.json",
    "research/configs/h3-lint-delta.json",
    "research/configs/h3-lint-delta-fixture.json",
)
CONVERTER = (
    "packages/runner/src/research/h1-sessions.ts",
    "packages/runner/scripts/h1-sessions.ts",
    "packages/runner/src/judge-check.ts",
    "packages/runner/src/research/guard-sessions.ts",
    "packages/runner/scripts/guard-sessions.ts",
)
RUN_CONFIG_PART = (
    "source",
    "draw",
    "model",
    "temperature",
    "max_tokens",
    "seeds",
    "openrouter_provider",
)
"""What a judge check's table holds its run to of the runner config `run_config` names (card GV47):
the run checked, the draw, the second judge, its seed and its upstream pin (E7's openai/flex);
its cassettes and caps move freely."""
EXCLUDED_KEYS = ("how_to", "hold_to", "comment", "comments")
"""The only config keys left out of the hash: prose, and a hold no script reads."""

CLASSES = ("analysis", "script", "helper", "converter", "config", "input")
CACHES = ("__pycache__", ".mypy_cache", ".pytest_cache", ".ruff_cache")
DEVIATION_TYPE = "decision"


class FrozenCodeChanged(RuntimeError):
    """The code or a config differs from the milestone and no deviation entry names it, or the
    freeze cannot be checked."""


class ShadowedModule(FrozenCodeChanged):
    """A file or folder in a covered script's folder bears the name of an importable top-level
    module, which Python would load in its place if the folder came first on the path."""


class UnsafePath(FrozenCodeChanged):
    """The process was not started with `python -P` (`sys.flags.safe_path`), so a script's own
    folder came first on the path for every import, the standard library's included."""


MODULE_SUFFIXES = (".py", ".pyc", ".pyw", ".pyd", ".so")
"""What Python loads as a top-level module from a folder on its path, besides a package folder."""


def _safe_path() -> bool:
    return bool(sys.flags.safe_path)


def require_safe_path(what: str) -> None:
    """Refuse, by name, unless the process runs with `python -P` (card PC18's fourth pass)."""
    if not _safe_path():
        raise UnsafePath(
            f"{what} runs only under `python -P` (sys.flags.safe_path): without it Python puts "
            "the script's folder first on the path for every import, so a planted file there "
            "(gettext.py, analysis.pyc) runs unseen; run `uv run python -P "
            "research/scripts/<script>.py` (the make targets do)"
        )


THESIS_TARGETS = (
    "h1-thesis-table",
    "h2-table",
    "h4-table",
    "residual-leaks",
    "judge-check",
    "instruction-arm",
    "f2-figure",
    "guard-baselines",
    "h3-lint-delta",
)
"""The Makefile targets that run the converter and the thesis scripts; their recipes are run-time
inputs, recorded in each result beside the manifest (`runtime_inputs`)."""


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


def listing_sha256(files: Iterable[Mapping[str, Any]]) -> str:
    """The combined sha256 of a manifest's files: over "<path>\\t<class>\\t<sha256>\\n", sorted."""
    rows = sorted(files, key=lambda f: str(f["path"]))
    listing = "".join(f"{f['path']}\t{f['class']}\t{f['sha256']}\n" for f in rows)
    return hashlib.sha256(listing.encode()).hexdigest()


# Python: the modules a script or an analysis module runs.


def _module_file(base: Path) -> Path | None:
    for candidate in (base.with_suffix(".py"), base / "__init__.py"):
        if candidate.is_file():
            return candidate
    return None


def _research_module(root: Path, module: str) -> Path | None:
    """The file under research/ an absolute module name resolves to, if any."""
    parts = module.split(".")
    if not parts[0] or parts[0] == "tests":
        return None
    return _module_file(root / RESEARCH_DIR / Path(*parts))


def _absolute_module(root: Path, module: str, first: Path | None) -> Path | None:
    """The file an absolute module name resolves to as Python finds it for a script run as
    `python <first>/<script>.py`: the script's own folder first (any name, a library's
    included), then research/. The top-level package is found once and its submodules within
    it, as Python's import system does."""
    parts = module.split(".")
    if not parts[0]:
        return None
    if first is not None and _module_file(first / parts[0]) is not None:
        return _module_file(first / Path(*parts))
    return _research_module(root, module)


def _relative_module(current: Path, level: int, module: str | None) -> Path:
    """The path `from <level dots><module>` names, relative to `current`'s package."""
    base = current.parent
    for _ in range(level - 1):
        base = base.parent
    return base / Path(*module.split(".")) if module else base


def _parent_packages(path: Path, root: Path) -> set[Path]:
    """Every package `__init__.py` Python runs before `path` (under research/, research aside)."""
    research = (root / RESEARCH_DIR).resolve()
    found: set[Path] = set()
    folder = path.resolve().parent
    while folder != research and research in folder.parents:
        init = folder / "__init__.py"
        if init.is_file():
            found.add(init)
        folder = folder.parent
    return found


def python_imports(path: Path, root: Path, *, script_dir: Path | None = None) -> set[Path]:
    """Every file under research/ that importing `path` runs: the modules it imports, directly or
    through another, absolute or relative, and their parent packages (not `path` itself). With
    `script_dir`, `path` is run as a script from that folder, so every absolute import, in `path`
    and in each module it reaches, is looked for there first (Python's `sys.path[0]`)."""
    seen: set[Path] = set()
    todo = [path.resolve()]
    start = todo[0]

    def add(found: Path | None) -> None:
        if found is None:
            return
        found = found.resolve()
        if found not in seen and found != start:
            seen.add(found)
            todo.append(found)

    for init in _parent_packages(start, root):
        add(init)
    while todo:
        current = todo.pop()
        for init in _parent_packages(current, root):
            add(init)
        tree = ast.parse(current.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    parts = alias.name.split(".")
                    for n in range(1, len(parts) + 1):
                        add(_absolute_module(root, ".".join(parts[:n]), script_dir))
            elif isinstance(node, ast.ImportFrom):
                if node.level == 0 and node.module:
                    parts = node.module.split(".")
                    for n in range(1, len(parts) + 1):
                        add(_absolute_module(root, ".".join(parts[:n]), script_dir))
                    for alias in node.names:
                        add(_absolute_module(root, f"{node.module}.{alias.name}", script_dir))
                elif node.level > 0:
                    base = _relative_module(current, node.level, node.module)
                    add(_module_file(base))
                    for alias in node.names:
                        add(_module_file(base / alias.name))
    return seen


def _found_elsewhere(name: str, root: Path, folder: Path) -> bool:
    """Whether `name` is a module Python would find without `folder`: built in, under research/,
    or anywhere else on this process's path (the standard library, an installed package)."""
    if name in sys.builtin_module_names or _research_module(root, name) is not None:
        return True
    others = []
    for entry in sys.path:
        try:
            if entry and Path(entry).resolve() != folder.resolve():
                others.append(entry)
        except OSError:
            continue
    try:
        return importlib.machinery.PathFinder.find_spec(name, others) is not None
    except (ImportError, ValueError):
        return False


def shadowing(root: Path, folders: Iterable[Path]) -> list[str]:
    """Each file or folder in a script folder whose stem is a top-level module Python would find
    elsewhere (built in, under research/, the standard library, an installed package), whatever
    the covered code imports: any module of the process could import it (argparse imports
    gettext). Files count by `MODULE_SUFFIXES` (`random.cpython-312-...so` by its first part),
    folders by name. Defence in depth: the scripts run under `python -P`, which never puts the
    folder on the path."""
    found: list[str] = []
    for folder in sorted({f.resolve() for f in folders}):
        if not folder.is_dir():
            continue
        for entry in sorted(folder.iterdir()):
            if entry.name == "__pycache__" or entry.name.startswith("."):
                continue
            if entry.is_dir():
                stem = entry.name
            elif entry.suffix in MODULE_SUFFIXES:
                stem = entry.name.split(".")[0]
            else:
                continue
            if stem and stem != "__init__" and _found_elsewhere(stem, root, folder):
                found.append(_rel(entry, root))
    return found


# TypeScript: the workspace files the converter runs.

_TS_STATIC = re.compile(
    r"(?<![\w$.])import\s+(type\s+)?([\w$*{}\s,]+?)\s+from\s*[\"']([^\"'\n]+)[\"']", re.S
)
_TS_SIDE = re.compile(r"(?<![\w$.])import\s*[\"']([^\"'\n]+)[\"']")
_TS_EXPORT = re.compile(
    r"(?<![\w$.])export\s+(type\s+)?(\*(?:\s+as\s+[\w$]+)?|\{[^}]*\})\s*from\s*[\"']([^\"'\n]+)[\"']",
    re.S,
)
_TS_DYNAMIC = re.compile(r"(?<![\w$.])import\(\s*[\"']([^\"'\n]+)[\"']\s*[,)]")
_TS_LINE_COMMENT = re.compile(r"(?m)^\s*//.*$")


def ts_specifiers(text: str) -> list[str]:
    """The module specifiers a TypeScript source imports by value: static and side-effect
    imports, re-exports and literal dynamic imports, but no `import type` or `export type`.

    Whole-line `//` comments are dropped; block comments are not (a string holding "/*" would
    take code with it), so an import written in a doc comment counts: the walk errs towards
    covering a file that does not run, never towards missing one that does."""
    text = _TS_LINE_COMMENT.sub("", text)
    found: list[str] = []
    for match in _TS_STATIC.finditer(text):
        type_only, _, source = match.groups()
        if not type_only:
            found.append(source)
    found += [m.group(1) for m in _TS_SIDE.finditer(text)]
    for match in _TS_EXPORT.finditer(text):
        type_only, _, source = match.groups()
        if not type_only:
            found.append(source)
    found += [m.group(1) for m in _TS_DYNAMIC.finditer(text)]
    return found


def _ts_file(base: Path) -> Path | None:
    """The source file a resolved specifier names (`./x.js` written for `./x.ts` included)."""
    if base.is_file():
        return base
    if base.suffix in (".js", ".mjs", ".cjs"):
        for suffix in (".ts", ".mts", ".cts", ".tsx"):
            candidate = base.with_suffix(suffix)
            if candidate.is_file():
                return candidate
    for suffix in (".ts", ".tsx", ".mts", ".js", ".mjs"):
        candidate = base.parent / f"{base.name}{suffix}"
        if candidate.is_file():
            return candidate
    for name in ("index.ts", "index.tsx", "index.js"):
        candidate = base / name
        if candidate.is_file():
            return candidate
    return None


def workspace_packages(root: Path) -> dict[str, Path]:
    """Each workspace package's name and folder, from pnpm-workspace.yaml's `packages` globs."""
    spec = root / "pnpm-workspace.yaml"
    globs: list[str] = []
    if spec.is_file():
        inside = False
        for line in spec.read_text(encoding="utf-8").splitlines():
            if re.match(r"^packages:\s*$", line):
                inside = True
                continue
            if inside:
                item = re.match(r"^\s+-\s*['\"]?([^'\"#\s]+)['\"]?", line)
                if item:
                    globs.append(item.group(1))
                elif line.strip() and not line.lstrip().startswith("#"):
                    inside = line.startswith(" ")
    out: dict[str, Path] = {}
    for pattern in globs:
        for folder in sorted(root.glob(pattern)):
            manifest = folder / "package.json"
            if manifest.is_file():
                name = json.loads(manifest.read_text(encoding="utf-8")).get("name")
                if isinstance(name, str):
                    out[name] = folder
    return out


def _export_target(entry: Any) -> str | None:
    if isinstance(entry, str):
        return entry
    if isinstance(entry, Mapping):
        for condition in ("import", "node", "default"):
            target = _export_target(entry.get(condition))
            if target is not None:
                return target
    return None


def _resolve_ts(spec: str, importer: Path, packages: Mapping[str, Path]) -> Path | None:
    if spec.startswith("."):
        return _ts_file(importer.parent / spec)
    for name, folder in packages.items():
        if spec != name and not spec.startswith(f"{name}/"):
            continue
        sub = "." + spec[len(name) :]
        package = json.loads((folder / "package.json").read_text(encoding="utf-8"))
        exports = package.get("exports")
        target: str | None = None
        if isinstance(exports, Mapping) and any(k.startswith(".") for k in exports):
            target = _export_target(exports.get(sub))
        elif sub == ".":
            target = _export_target(exports) or package.get("main") or "index.ts"
        return None if target is None else _ts_file(folder / target)
    return None


def ts_value_imports(path: Path, root: Path | None = None) -> set[Path]:
    """Every workspace file importing `path` runs, walked transitively (not `path` itself)."""
    packages = workspace_packages(root) if root is not None else {}
    start = path.resolve()
    seen: set[Path] = set()
    todo = [start]
    while todo:
        current = todo.pop()
        if current.suffix not in (".ts", ".tsx", ".mts", ".cts", ".js", ".mjs", ".cjs"):
            continue
        for spec in ts_specifiers(current.read_text(encoding="utf-8")):
            found = _resolve_ts(spec, current, packages)
            if found is None:
                continue
            found = found.resolve()
            if found != start and found not in seen and "node_modules" not in found.parts:
                seen.add(found)
                todo.append(found)
    return seen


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

    for key in ("interim_items_from", "h1_interim_items_from"):
        # Card PC14: E1's table also names H1's own interim config (h1_interim_items_from).
        for name in config.get(key, []) or []:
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
    bias = config.get("bias_from")
    if isinstance(bias, Mapping) and bias.get("file"):
        # Card PC14: E1 reads two figures of the C4 walk at one preset and kind.
        name = str(bias["file"])
        path = root / name
        if path.is_file():
            kinds = json.loads(path.read_text(encoding="utf-8"))["by_preset"]
            figures = (
                kinds.get(str(bias.get("preset")), {})
                .get("kinds", {})
                .get(str(bias.get("kind")), {})
            )
            part = {k: figures.get(k) for k in ("c3_denied_leak", "c4_denied_leak")}
            out[f"{name}#bias"] = _json_sha256({**dict(bias), **part})
        else:
            out[f"{name}#bias"] = "missing"
    listing = config.get("listing")
    if isinstance(listing, str) and isinstance(config.get("models"), list):
        # Card PC14: F2 reads each model's entry of a saved model listing for its parameters.
        path = root / listing
        if path.is_file():
            data = json.loads(path.read_text(encoding="utf-8"))
            entries = data.get("data", data) if isinstance(data, Mapping) else data
            wanted = {str(m.get("listing_id")) for m in config["models"] if isinstance(m, Mapping)}
            listed = sorted(
                (
                    {k: e.get(k) for k in ("id", "hugging_face_id", "description")}
                    for e in entries
                    if isinstance(e, Mapping) and e.get("id") in wanted
                ),
                key=lambda e: str(e["id"]),
            )
            out[f"{listing}#parameters"] = _json_sha256(listed)
        else:
            out[f"{listing}#parameters"] = "missing"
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
    if config.get("run_config"):
        # Card GV47: the part of the judge check's runner config the script holds its run to.
        name = str(config["run_config"])
        path = root / name
        if path.is_file():
            data = json.loads(path.read_text(encoding="utf-8"))
            part = {k: data.get(k) for k in RUN_CONFIG_PART}
            out[f"{name}#draw"] = _json_sha256(part)
        else:
            out[f"{name}#draw"] = "missing"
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
    python: list[Path] = []
    for path in sorted(analysis.rglob("*")):
        parts = path.relative_to(analysis).parts
        if path.is_file() and not any(p in CACHES for p in parts) and path.suffix != ".pyc":
            entries[_rel(path, root)] = ("analysis", file_sha256(path))
            if path.suffix == ".py":
                python.append(path)
    walks: list[tuple[Path, Path | None]] = [(path, None) for path in python]
    for name in scripts:
        path = root / name
        entries[name] = ("script", file_sha256(path))
        walks.append((path, path.parent))
    for path, script_dir in walks:
        for found in sorted(python_imports(path, root, script_dir=script_dir)):
            rel = _rel(found, root)
            if rel not in entries:
                entries[rel] = ("helper", file_sha256(found))
    shadows = shadowing(root, [(root / name).parent for name in scripts])
    if shadows:
        raise ShadowedModule(
            f"{', '.join(shadows)} in a thesis script's folder bears the name of an importable "
            "module: a run with the folder first on the path would load it in that module's "
            "place; rename or remove it (shadowing a library is never intended)"
        )
    for name in converter:
        path = root / name
        entries[name] = ("converter", file_sha256(path))
    for name in converter:
        for found in sorted(ts_value_imports(root / name, root)):
            rel = _rel(found, root)
            entries.setdefault(rel, ("converter", file_sha256(found)))
    for name in configs:
        path = root / name
        entries[name] = ("config", config_sha256(path))
        for key, digest in _inputs(json.loads(path.read_text(encoding="utf-8")), root).items():
            entries.setdefault(key, ("input", digest))
    files = [{"path": p, "class": entries[p][0], "sha256": entries[p][1]} for p in sorted(entries)]
    return {"files": files, "combined_sha256": listing_sha256(files)}


def config_path_of(path: Path, root: Path = REPO) -> str:
    """A config's path from the repository root, as the freeze lists it."""
    try:
        return path.resolve().relative_to(root.resolve()).as_posix()
    except ValueError:
        return path.as_posix()


def milestone_path(root: Path, name: str) -> Path:
    return root / FREEZE_DIR / f"{name}.json"


def write_milestone(
    name: str, root: Path = REPO, *, tag: str, date: str, **lists: Sequence[str]
) -> Path:
    """Write the milestone file from the current tree; never over an existing one."""
    require_safe_path("writing the freeze milestone")
    if MILESTONE_NAME.fullmatch(name) is None:
        raise ValueError(
            f"{name!r} is no milestone's name: a freeze is taken for a tag of the registration, "
            "prereg-vN with N from 1, and the scripts hold to no other"
        )
    path = milestone_path(root, name)
    if path.exists():
        raise FileExistsError(f"{path} exists: a milestone is written once")
    manifest = build_manifest(root, **lists)
    path.parent.mkdir(parents=True, exist_ok=True)
    data = {"name": name, "tag": tag, "date": date, **manifest}
    # Bytes, so Windows writes "\n" as "\n": the tagged copy and the checkout then agree.
    path.write_bytes((json.dumps(data, indent=2, sort_keys=True) + "\n").encode("utf-8"))
    return path


def _git(root: Path, *args: str) -> subprocess.CompletedProcess[bytes] | None:
    try:
        return subprocess.run(["git", *args], cwd=root, capture_output=True, check=False)
    except OSError:
        return None


def _tag_exists(root: Path, tag: str) -> bool:
    done = _git(root, "rev-parse", "-q", "--verify", f"refs/tags/{tag}")
    return done is not None and done.returncode == 0


def _version(name: str) -> int:
    """A milestone's place: N for `prereg-vN`, 0 for `prereg-interim`, below them all."""
    match = MILESTONE_NAME.fullmatch(name)
    return int(match[1]) if match is not None and match[1] else 0


def recorded_milestone(root: Path = REPO) -> str | None:
    """The milestone a run holds to: of the names that have a file, had one in the history or have
    a tag, the one with the highest N; None when none is found. A `.json` of any other name in the
    freeze folder is refused."""
    folder = root / FREEZE_DIR
    found: set[str] = set()
    if folder.is_dir():
        for path in sorted(folder.iterdir()):
            if path.suffix.lower() != ".json":
                continue
            if path.suffix != ".json" or MILESTONE_NAME.fullmatch(path.stem) is None:
                raise FrozenCodeChanged(
                    f"{FREEZE_DIR}/{path.name} is not a milestone's name (prereg-vN.json): a "
                    "freeze under a name no script holds to would pass for none; rename it or "
                    "remove it"
                )
            found.add(path.stem)
    log = _git(root, "log", "--all", "--format=", "--name-only", "--", FREEZE_DIR)
    if log is not None and log.returncode == 0:
        found |= {Path(line).stem for line in log.stdout.decode("utf-8").split("\n") if line}
    tags = _git(root, "tag", "--list", "prereg-*")
    if tags is not None and tags.returncode == 0:
        found |= set(tags.stdout.decode("utf-8").split())
    names = [n for n in found if MILESTONE_NAME.fullmatch(n)]
    return max(names, key=_version, default=None)


def history_unknown(root: Path = REPO) -> str | None:
    """Why this tree cannot show whether a milestone was ever recorded, or None when it can."""
    shallow = _git(root, "rev-parse", "--is-shallow-repository")
    if shallow is None or shallow.returncode != 0:
        return "not run in a git repository"
    if shallow.stdout.strip() == b"true":
        return "run in a shallow clone, which holds no history"
    return None


def freeze_recorded(root: Path = REPO) -> bool:
    """Whether a freeze is recorded (`recorded_milestone`). Once it is, the confirmatory path
    writes no decision (research/scripts/h1_table.py)."""
    return recorded_milestone(root) is not None


def analysis_commit(root: Path, files: Iterable[Mapping[str, Any]]) -> dict[str, Any]:
    """The last commit that changed a file the manifest covers, and the covered files that differ
    from HEAD. That commit, and not HEAD, dates the analysis: a later commit that touches no
    covered file leaves a rerun's bytes as they were. The analysis package is asked for as a
    folder, since the manifest takes whatever it holds and a file deleted from it is in no list."""
    named = {str(f["path"]).split("#")[0] for f in files}
    paths = [ANALYSIS_DIR, *sorted(p for p in named if not p.startswith(f"{ANALYSIS_DIR}/"))]
    unknown: dict[str, Any] = {"sha": None, "uncommitted": None}
    why = history_unknown(root)
    if why is not None:
        return {**unknown, "reason": why}
    last = _git(root, "log", "-1", "--format=%H", "--", *paths)
    status = _git(
        root,
        *("--no-optional-locks", "status", "--porcelain=v1", "-z", "-uall", "--no-renames"),
        "--",
        *paths,
    )
    if last is None or last.returncode != 0 or status is None or status.returncode != 0:
        return {**unknown, "reason": "git could not date the analysis"}
    sha = last.stdout.decode().strip() or None
    changed = [e[3:] for e in status.stdout.decode("utf-8").split("\0") if len(e) > 3]
    reason = None if sha else "no covered file is committed"
    return {"sha": sha, "uncommitted": sorted(changed), "reason": reason}


def _unheld_reason(root: Path, commit: Mapping[str, Any]) -> str:
    """What a result held to no milestone says of itself. A commit dates the analysis only when
    there is one and every covered file is as it left them."""
    unknown = history_unknown(root)
    if unknown is not None:
        return (
            f"whether a freeze was taken cannot be known here: {unknown}, so a milestone deleted "
            "or never fetched would not be seen; none is in the tree and this result is held to "
            "none. "
            "analysis_sha256 names the code that ran"
        )
    if commit["sha"] is not None and not commit["uncommitted"]:
        dated = "and the commit named dates it"
    else:
        left = ", ".join(commit["uncommitted"] or []) or str(commit["reason"])
        dated = f"and no commit dates it: {left}"
    return (
        "no freeze was taken: no milestone fixed this analysis before the run, so nothing here "
        f"shows it was fixed in advance; analysis_sha256 names the code that ran {dated}"
    )


def settle(table: Mapping[str, Any], freeze: Mapping[str, Any]) -> dict[str, Any]:
    """A table with its freeze record, and, when it is held to no milestone, with no verdict.

    Held to one, the table stands as built. Held to none (card PC21), it decides nothing and says
    so at the top (`EXPLORATORY`); a registered decision is taken out, and what the rule would read
    off the numbers stands apart in `exploratory_reading`, without a verdict's words."""
    if freeze["held_to"] is not None:
        return {**table, "freeze": freeze}
    out = {k: v for k, v in table.items() if k != "decision"}
    out |= {"decides": False, EXPLORATORY: freeze["reason"]}
    decision = table.get("decision")
    if isinstance(decision, Mapping):
        reading: dict[str, Any] = {
            k: _READS.get(v, v) if isinstance(v, str) else v
            for k, v in decision.items()
            if k != "reasons"
        }
        if "reasons" in decision:
            reading["reasons"] = [r.replace("undecided", "left open") for r in decision["reasons"]]
        reading["reads_as"] = (
            "what the registered rule would read off these numbers had the analysis been fixed "
            "before them; it was not, so this is no decision and no test of a hypothesis"
        )
        out["exploratory_reading"] = reading
    return {**out, "freeze": freeze}


def _committed(root: Path, rel: str) -> bool:
    """Whether `rel` is tracked and its text unchanged against HEAD, staged or not (line endings
    aside, so a checkout's line-ending setting cannot decide it)."""
    tracked = _git(root, "ls-files", "--error-unmatch", "--", rel)
    if tracked is None or tracked.returncode != 0:
        return False
    head = _git(root, "show", f"HEAD:./{rel}")
    if head is None or head.returncode != 0:
        return False
    return text_sha256(head.stdout) == file_sha256(root / rel)


def names_path(body: str, path: str) -> bool:
    """Whether `body` names `path` as a whole path: not inside a longer path or name (P12d:
    "research/analysis/h1.pyx" does not name "research/analysis/h1.py"); a sentence's closing
    punctuation after it is no part of it."""
    pattern = rf"(?<![\w./\\-]){re.escape(path)}(?![\w/\\-]|\.\w)"
    return re.search(pattern, body) is not None


def _deviation(path: Path, root: Path, differing: Iterable[str]) -> dict[str, Any]:
    log = (root / "docs" / "log").resolve()
    resolved = path.resolve()
    if not resolved.is_file() or log not in resolved.parents:
        raise FrozenCodeChanged(
            f"the deviation entry {path} is not an entry under docs/log/: name the log entry that "
            "records the deviation and its reason"
        )
    rel = _rel(resolved, root)
    if not _committed(root, rel):
        raise FrozenCodeChanged(
            f"the deviation entry {rel} is not committed (tracked and unchanged against HEAD): "
            "commit the entry before the run that names it"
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
    declared = frontmatter_list(parts[1], "deviation")
    if not declared:
        raise FrozenCodeChanged(
            f"the deviation entry {path} declares no deviation in its frontmatter: a `deviation:` "
            "field lists each changed path (docs/conventions/documentation.md)"
        )
    whole = set(declared)
    undeclared = [f for f in differing if f not in whole]
    if undeclared:
        raise FrozenCodeChanged(
            f"the deviation entry {path}'s frontmatter declares {', '.join(declared)}, not "
            f"{', '.join(undeclared)}: its `deviation:` field lists each changed path"
        )
    body = parts[2]
    if "deviation" not in body.lower():
        raise FrozenCodeChanged(f"the deviation entry {path} does not call itself a deviation")
    unnamed = [f for f in differing if not names_path(body, f.split("#")[0])]
    if unnamed:
        raise FrozenCodeChanged(
            f"the deviation entry {path} names none of {', '.join(unnamed)}: it must name each "
            "changed file by its whole path"
        )
    return {"path": rel, "sha256": file_sha256(resolved), "declared": declared}


check_deviation = _deviation
"""The deviation check, for a partner's recorded deviation (`analysis.partner`)."""


def frontmatter_list(frontmatter: str, key: str) -> list[str]:
    """The items of a `key:` list in a log entry's frontmatter ("  - item" lines), or []."""
    items: list[str] = []
    inside = False
    for line in frontmatter.splitlines():
        if re.match(rf"^{re.escape(key)}:\s*$", line):
            inside = True
            continue
        if inside:
            item = re.match(r"^\s+-\s+(.*?)\s*$", line)
            if item is None:
                break
            value = item.group(1)
            if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
                value = value[1:-1]
            items.append(value)
    return items


def runtime_inputs(root: Path, frozen_configs: Sequence[str]) -> list[dict[str, str]]:
    """What the converter's and the scripts' commands read that the manifest does not hold, each
    path with its sha256: each thesis target's Makefile recipe (`Makefile#<target>`), the runner
    configs those recipes name, and each benchmark fixture's manifest.json. Recorded in every
    result so a reader sees the inputs; never frozen, since a pilot config's spend fields move."""
    out: list[dict[str, str]] = []
    makefile = root / "Makefile"
    configs: list[str] = []
    if makefile.is_file():
        lines = makefile.read_text(encoding="utf-8").replace("\r\n", "\n").split("\n")
        for target in THESIS_TARGETS:
            start = next((i for i, x in enumerate(lines) if x.startswith(f"{target}:")), None)
            if start is None:
                continue
            recipe = []
            for line in lines[start + 1 :]:
                if not line.startswith("\t"):
                    break
                recipe.append(line)
            text = "\n".join([lines[start], *recipe]) + "\n"
            out.append({"path": f"Makefile#{target}", "sha256": text_sha256(text.encode())})
            for found in re.findall(r"research/configs/[\w./-]+?\.json", "\n".join(recipe)):
                if found not in frozen_configs and found not in configs:
                    configs.append(found)
    for name in configs:
        path = root / name
        out.append({"path": name, "sha256": file_sha256(path) if path.is_file() else "missing"})
    for path in sorted(root.glob("fixtures/bench/*/manifest.json")):
        out.append({"path": _rel(path, root), "sha256": file_sha256(path)})
    return out


def _checked_milestone(path: Path, root: Path, name: str) -> tuple[dict[str, Any], list[str]]:
    """The milestone, after checking it against its own combined hash and its tag's copy."""
    rel = f"{FREEZE_DIR}/{name}.json"
    raw = path.read_bytes()
    try:
        held = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise FrozenCodeChanged(f"the milestone {rel} is not JSON: {error}") from error
    files = held.get("files") if isinstance(held, Mapping) else None
    if (
        not isinstance(held, Mapping)
        or held.get("name") != name
        or not isinstance(held.get("combined_sha256"), str)
        or not isinstance(files, list)
        or not all(
            isinstance(f, Mapping)
            and isinstance(f.get("path"), str)
            and f.get("class") in CLASSES
            and isinstance(f.get("sha256"), str)
            for f in files
        )
        or len({f["path"] for f in files}) != len(files)
    ):
        raise FrozenCodeChanged(
            f"the milestone {rel} is malformed: it names itself {name!r} and lists each file "
            "once, with its path, a class of the manifest's and its sha256"
        )
    if listing_sha256(files) != held["combined_sha256"]:
        raise FrozenCodeChanged(
            f"the milestone {rel}'s files do not give its combined_sha256 "
            f"{held['combined_sha256']}: the milestone was edited after it was written"
        )
    checked: list[str] = []
    for tag in sorted({name, str(held.get("tag") or name)}):
        if not _tag_exists(root, tag):
            continue
        tagged = _git(root, "show", f"refs/tags/{tag}:{rel}")
        if tagged is None or tagged.returncode != 0:
            raise FrozenCodeChanged(
                f"the tag {tag} exists and its tree holds no {rel}: the milestone must be "
                "committed in the tagged commit"
            )
        if text_sha256(tagged.stdout) != text_sha256(raw):
            raise FrozenCodeChanged(
                f"{rel} differs from its copy at the tag {tag}: the milestone is fixed at the tag "
                "and never rewritten"
            )
        checked.append(tag)
    if not _committed(root, rel):
        raise FrozenCodeChanged(
            f"the milestone {rel} is not committed (tracked and unchanged against HEAD): before "
            "the tag, HEAD is its only anchor; commit it as written, never rewritten"
        )
    return dict(held), checked


def freeze_record(
    root: Path = REPO,
    *,
    deviation: Path | None,
    config_path: str | None = None,
    **lists: Sequence[str],
) -> dict[str, Any]:
    """What a thesis script records of the freeze; refuses what the module docstring says."""
    require_safe_path("a thesis table script")
    manifest = build_manifest(root, **lists)
    frozen_configs = lists.get("configs", THESIS_CONFIGS)
    ran = {
        "analysis_sha256": manifest["combined_sha256"],
        "commit": analysis_commit(root, manifest["files"]),
        "manifest": manifest,
        "runtime_inputs": runtime_inputs(root, frozen_configs),
    }
    name = recorded_milestone(root)
    if name is None:
        if deviation is not None:
            raise FrozenCodeChanged(
                f"no freeze was taken, so {deviation} can name no deviation from one: run without "
                "--deviation"
            )
        return {
            "milestone": None,
            "held_to": None,
            "reason": _unheld_reason(root, ran["commit"]),
            "differing": [],
            "deviation": None,
            **ran,
        }
    path = milestone_path(root, name)
    rel = f"{FREEZE_DIR}/{name}.json"
    if not path.exists():
        raise FrozenCodeChanged(
            f"the tag {name} is made or the history holds {rel}, and the file is not in the tree: "
            "restore it; once a freeze is recorded no table runs without it"
        )
    held, tags_checked = _checked_milestone(path, root, name)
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
            "file_sha256": file_sha256(path),
            "committed": True,
            "tags_checked": tags_checked,
            "tag_check": {"ran": True, "reason": None}
            if tags_checked
            else {
                "ran": False,
                "reason": f"no tag {name} in this clone (not yet made, or tags not fetched): the "
                "milestone was checked against its own combined sha256 and HEAD only; fetch the "
                "tags and rerun to check it against the tag",
            },
        },
        "held_to": held["combined_sha256"],
        "reason": None,
        "differing": differing,
        "deviation": None,
        **ran,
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
