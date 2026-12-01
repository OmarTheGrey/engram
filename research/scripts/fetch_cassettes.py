"""A live run's cassettes, deposited on Zenodo and fetched back by sha256 (card DEPOSIT, ADR 0036).

Fetch, what a reader runs (`make fetch-cassettes RUN=<name>`):

    uv run python research/scripts/fetch_cassettes.py fetch \\
        --record research/configs/deposits/<name>.json

reads the deposit record, downloads the archive once into
`.engram/upstream/zenodo/<environment>/<record id>/` (the only network this
script uses; under ENGRAM_OFFLINE=1 it reads an archive already there or
fails), checks the archive's sha256 against the record, checks every member
against the record's list (a regular file at a safe relative path, named in
the list, its sha256 the listed one, and every listed file present) before
writing anything, and unpacks into the run's cassette path, the folder
`make run CONFIG=<config> MODEL=<model> REPLAY=1` reads. A folder already
there that matches the list is left as it is; one that differs is refused.

Pack, what the operator runs after a live run's results are committed
(docs/conventions/deposit.md):

    uv run python research/scripts/fetch_cassettes.py pack \\
        --config research/configs/<run>.json --model <provider/model> \\
        --commit <sha> --environment production|sandbox --record-id <id> \\
        --doi <doi> --license <licence>

runs the pre-upload check over the run's cassette folder (every file a
cassette of the run's benchmark, no provider key, no dogfood content, AGENTS.md
rule 12) and only then writes the archive and the record into
`.engram/deposits/<run>/`. Check (`check --record <file>`) compares a present
folder with its record.

The record's DOI, record id and the archive's sha256 are what the script
trusts: the download URL is built from the record id and checked by the
sha256, never trusted alone. The standard library only (tarfile, gzip,
hashlib, urllib).
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import io
import json
import os
import re
import shutil
import sys
import tarfile
import urllib.request
import zlib
from collections.abc import Callable, Iterator, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path, PurePosixPath
from typing import IO, Any

from scripts.results_io import REPO

SCHEMA = "engram-deposit/1"
ENVIRONMENTS = {
    "production": ("https://zenodo.org", "10.5281"),
    "sandbox": ("https://sandbox.zenodo.org", "10.5072"),
}
PROVIDER_KEYS = "packages/runner/src/model/provider-keys.json"
USER_AGENT = "engram-fetch-cassettes/1"

HEX64 = re.compile(r"^[0-9a-f]{64}$")
COMMIT = re.compile(r"^[0-9a-f]{40}$")
SAFE_SEGMENT = re.compile(r"^[A-Za-z0-9._-]+$")
ARCHIVE_NAME = re.compile(r"^[A-Za-z0-9._-]+\.tar\.gz$")
CASSETTE_NAME = re.compile(r"^[0-9a-f]{64}\.json$")

# The item prefix a benchmark's cassettes carry in their context, where it is
# not the benchmark's own name (packages/runner/src: lint-faults.ts, replay-validate.ts).
ITEM_PREFIX = {"lint-faults": "faults", "replay-validate": "synthetic", "replay-drift": "synthetic"}

# Provider key shapes, each refused wherever it appears in a cassette's strings.
KEY_SHAPES = {
    "anthropic": r"sk-ant-[A-Za-z0-9_-]{20,}",
    "openrouter": r"sk-or-v1-[0-9a-f]{32,}",
    "openai project": r"sk-proj-[A-Za-z0-9_-]{20,}",
    "openai or deepseek": r"sk-[A-Za-z0-9]{32,}",
    "google": r"AIza[0-9A-Za-z_-]{35}",
    "groq": r"gsk_[A-Za-z0-9]{40,}",
    "xai": r"xai-[A-Za-z0-9]{40,}",
    "huggingface": r"hf_[A-Za-z0-9]{30,}",
    "nvidia": r"nvapi-[A-Za-z0-9_-]{40,}",
}
KEY_PATTERNS = {k: re.compile(r"(?<![A-Za-z0-9])" + v) for k, v in KEY_SHAPES.items()}
# A field a request would carry a credential in, compared lowercased without - and _.
CREDENTIAL_FIELDS = {
    "authorization",
    "proxyauthorization",
    "apikey",
    "xapikey",
    "accesstoken",
    "bearertoken",
    "secretkey",
}
# What marks dogfood content (docs/dogfood.md): a member's Claude Code project
# folder, the dogfood's log, and the dogfood members' person scopes. Matched on
# strings with every run of slashes and backslashes made one "/", lowercased.
DOGFOOD_MARKERS = (
    ".claude/projects",
    ".engram/engram.db",
    "person:omar",
    "person:mohamad",
    "person:shady",
)


class DepositRefused(Exception):
    """A record, archive, folder or target the procedure refuses; nothing written to the target."""


@dataclass(frozen=True)
class Outcome:
    status: str  # "unpacked" or "present"
    target: Path
    files: int


# The record.


def _no_duplicates(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for k, v in pairs:
        if k in out:
            raise DepositRefused(f"record names {k!r} twice")
        out[k] = v
    return out


def _field(name: str, why: str) -> DepositRefused:
    return DepositRefused(f"record field '{name}': {why}")


def safe_relative(path: str) -> bool:
    """A relative POSIX path of plain parts: no root, drive, backslash, '.', '..' or empty part."""
    if not path or path.startswith("/") or "\\" in path:
        return False
    return all(SAFE_SEGMENT.match(p) and p not in (".", "..") for p in path.split("/"))


def _canonical_json(value: Any) -> str:
    """@engram/core's canonicalJson for the JSON a config holds (sorted keys, no spaces)."""
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def run_cassette_path(config: Mapping[str, Any], model: str) -> str:
    """The repo-relative folder `make run ... MODEL=<model> LIVE=1` records into and REPLAY=1 reads.

    packages/runner/src/live.ts: `.engram/runs/<name>-live/<provider>/<model id
    parts, each ':' made '_'>/<cassettes, or cassettes-upstream-<12 hex> of the
    config's openrouter_provider pin>`.
    """
    provider, _, model_id = model.partition("/")
    if not provider or not model_id:
        raise DepositRefused(f"model {model} is not provider/model-id")
    parts = [p.replace(":", "_") for p in [provider, *model_id.split("/")]]
    if not all(SAFE_SEGMENT.match(p) and p not in (".", "..") for p in parts):
        raise DepositRefused(f"model {model} does not name a safe directory")
    pin = config.get("openrouter_provider")
    folder = (
        "cassettes"
        if pin is None
        else "cassettes-upstream-"
        + hashlib.sha256(_canonical_json(pin).encode("utf-8")).hexdigest()[:12]
    )
    return "/".join([".engram", "runs", f"{config['name']}-live", *parts, folder])


def _run_config(repo: Path, path: str) -> dict[str, Any]:
    if not safe_relative(path) or not path.startswith("research/"):
        raise _field("config", f"{path!r} is not a path under research/")
    file = repo / path
    if not file.is_file():
        raise _field("config", f"{path} does not exist")
    config = json.loads(file.read_text(encoding="utf-8"))
    if not isinstance(config, dict) or not isinstance(config.get("name"), str):
        raise _field("config", f"{path} is not a run config with a name")
    if "suite" in config:
        raise _field("config", f"{path} is a suite; a deposit is of one run (ADR 0036)")
    return config


def _target(repo: Path, target: Any, expected: str) -> Path:
    """The record's target, refused unless it is strictly inside `.engram/` and the run's path."""
    if not isinstance(target, str) or not safe_relative(target):
        raise DepositRefused(f"target {target!r} is not a plain relative path")
    if not target.startswith(".engram/"):
        raise DepositRefused(f"target {target} is outside .engram/")
    resolved = (repo / target).resolve()
    scratch = (repo / ".engram").resolve()
    if not resolved.is_relative_to(scratch) or resolved == scratch:
        raise DepositRefused(f"target {target} resolves outside .engram/")
    if target != expected:
        raise DepositRefused(f"target {target} is not the run's cassette path {expected}")
    return resolved


def validate_record(record: Any, repo: Path) -> dict[str, Any]:
    """The record checked field by field; its target checked against the run's cassette path."""
    if not isinstance(record, dict):
        raise DepositRefused("a deposit record is a JSON object")
    if record.get("schema") != SCHEMA:
        raise _field("schema", f"must be {SCHEMA}")
    config = _run_config(repo, str(record.get("config", "")))
    if record.get("run") != config["name"]:
        raise _field("run", f"{record.get('run')!r} is not the config's name {config['name']!r}")
    model = record.get("model")
    if not isinstance(model, str):
        raise _field("model", "must be the provider/model the run was made with")
    if not isinstance(record.get("commit"), str) or not COMMIT.match(record["commit"]):
        raise _field("commit", "must be the full sha of the commit holding the run's results")
    zenodo = record.get("zenodo")
    if not isinstance(zenodo, dict) or zenodo.get("environment") not in ENVIRONMENTS:
        raise _field("zenodo", f"environment must be one of {sorted(ENVIRONMENTS)}")
    record_id = zenodo.get("record_id")
    if not isinstance(record_id, str) or not record_id.isdigit() or record_id.startswith("0"):
        raise _field("zenodo", "record_id must be the record's number")
    prefix = ENVIRONMENTS[zenodo["environment"]][1]
    if zenodo.get("doi") != f"{prefix}/zenodo.{record_id}":
        raise _field("zenodo", f"doi must be {prefix}/zenodo.{record_id}, the record's own DOI")
    if not isinstance(record.get("license"), str) or not record["license"].strip():
        raise _field("license", "must name the deposit's licence")
    archive = record.get("archive")
    if (
        not isinstance(archive, dict)
        or not isinstance(archive.get("file"), str)
        or not ARCHIVE_NAME.match(archive["file"])
        or not isinstance(archive.get("sha256"), str)
        or not HEX64.match(archive["sha256"])
    ):
        raise _field("archive", "must hold a plain .tar.gz file name and its sha256")
    files = record.get("files")
    if not isinstance(files, dict) or not files:
        raise _field("files", "must list every cassette file with its sha256; it is empty")
    for name, digest in files.items():
        if not safe_relative(name):
            raise _field("files", f"unsafe path {name!r}")
        if not isinstance(digest, str) or not HEX64.match(digest):
            raise _field("files", f"{name}: not a sha256")
    _target(repo, record.get("target"), run_cassette_path(config, model))
    return record


def load_record(path: Path, *, repo: Path = REPO) -> dict[str, Any]:
    record = json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=_no_duplicates)
    return validate_record(record, repo)


# The archive.


def download_url(record: Mapping[str, Any]) -> str:
    host = ENVIRONMENTS[record["zenodo"]["environment"]][0]
    record_id, file = record["zenodo"]["record_id"], record["archive"]["file"]
    return f"{host}/records/{record_id}/files/{file}?download=1"


def archive_path(repo: Path, record: Mapping[str, Any]) -> Path:
    zenodo = record["zenodo"]
    folder = repo / ".engram/upstream/zenodo" / str(zenodo["environment"])
    return folder / str(zenodo["record_id"]) / str(record["archive"]["file"])


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as f:
        while chunk := f.read(1 << 20):
            digest.update(chunk)
    return digest.hexdigest()


def _urlopen(url: str) -> IO[bytes]:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    response: IO[bytes] = urllib.request.urlopen(request, timeout=60)
    return response


def ensure_archive(
    record: Mapping[str, Any],
    repo: Path,
    *,
    env: Mapping[str, str],
    opener: Callable[[str], IO[bytes]],
) -> Path:
    """The record's archive in .engram/upstream, downloaded when missing and allowed, hashed."""
    path = archive_path(repo, record)
    expected = record["archive"]["sha256"]
    if not path.exists():
        if env.get("ENGRAM_OFFLINE") == "1":
            raise DepositRefused(f"{path} is missing and ENGRAM_OFFLINE=1 forbids the download")
        url = download_url(record)
        path.parent.mkdir(parents=True, exist_ok=True)
        part = path.with_name(path.name + ".part")
        digest = hashlib.sha256()
        try:
            with opener(url) as response, part.open("wb") as f:
                while chunk := response.read(1 << 20):
                    digest.update(chunk)
                    f.write(chunk)
        except BaseException:
            part.unlink(missing_ok=True)
            raise
        if digest.hexdigest() != expected:
            part.unlink()
            raise DepositRefused(
                f"download of {url}: sha256 differs from the record's {expected}; nothing kept"
            )
        part.replace(path)
    if _sha256_file(path) != expected:
        raise DepositRefused(f"archive {path}: sha256 differs from the record's {expected}")
    return path


def _member_name(info: tarfile.TarInfo) -> str:
    name = info.name
    if not safe_relative(name) or PurePosixPath(name).as_posix() != name:
        raise DepositRefused(f"unsafe member {name!r} in the archive (absolute, '..' or not plain)")
    if not info.isreg():
        raise DepositRefused(f"member {name} is not a regular file")
    return name


def verify_archive(archive: Path, files: Mapping[str, str]) -> None:
    """Each member a listed regular file at a safe path with its sha256; each listed one there.

    Reads only: nothing is written until every check has passed.
    """
    seen: set[str] = set()
    try:
        _verify_members(archive, files, seen)
    except (tarfile.TarError, EOFError, gzip.BadGzipFile, zlib.error) as e:
        raise DepositRefused(f"archive {archive} is not a readable tar.gz: {e}") from e
    missing = sorted(set(files) - seen)
    if missing:
        raise DepositRefused(
            f"{len(missing)} listed file(s) missing from the archive, first {missing[0]}"
        )


def _verify_members(archive: Path, files: Mapping[str, str], seen: set[str]) -> None:
    with tarfile.open(archive, mode="r:gz") as tar:
        for info in tar:
            if info.isdir() and safe_relative(info.name.rstrip("/")):
                continue
            name = _member_name(info)
            if name in seen:
                raise DepositRefused(f"member {name} is in the archive more than once")
            seen.add(name)
            if name not in files:
                raise DepositRefused(f"member {name} is not in the record's list")
            stream = tar.extractfile(info)
            assert stream is not None
            digest = hashlib.sha256()
            while chunk := stream.read(1 << 20):
                digest.update(chunk)
            if digest.hexdigest() != files[name]:
                raise DepositRefused(f"member {name}: sha256 differs from the record's")


def _unpack(archive: Path, files: Mapping[str, str], target: Path) -> None:
    """Unpack into a staging folder beside the target, check each file again, then rename it in."""
    target.parent.mkdir(parents=True, exist_ok=True)
    staging = target.with_name(f"{target.name}.fetch-{os.getpid()}")
    if staging.exists():
        shutil.rmtree(staging)
    try:
        with tarfile.open(archive, mode="r:gz") as tar:
            for info in tar:
                if info.isdir():
                    continue
                name = _member_name(info)
                dest = staging.joinpath(*name.split("/"))
                dest.parent.mkdir(parents=True, exist_ok=True)
                stream = tar.extractfile(info)
                assert stream is not None
                digest = hashlib.sha256()
                with dest.open("wb") as out:
                    while chunk := stream.read(1 << 20):
                        digest.update(chunk)
                        out.write(chunk)
                if digest.hexdigest() != files[name]:
                    raise DepositRefused(f"member {name}: sha256 differs on unpacking")
        if target.exists():
            target.rmdir()  # empty: a non-empty folder was refused before
        staging.replace(target)
    finally:
        if staging.exists():
            shutil.rmtree(staging)


def _folder_files(folder: Path) -> Iterator[str]:
    for p in sorted(folder.rglob("*")):
        if not p.is_dir():
            yield p.relative_to(folder).as_posix()


def folder_differences(folder: Path, files: Mapping[str, str]) -> list[str]:
    """Each way a folder differs from a record's list, sorted by path; empty when it matches."""
    present = set(_folder_files(folder))
    out: list[tuple[str, str]] = []
    for name in sorted(set(files) | present):
        if name not in present:
            out.append((name, "missing"))
        elif name not in files:
            out.append((name, "not in the record's list"))
        elif _sha256_file(folder / name) != files[name]:
            out.append((name, "sha256 differs"))
    return [f"{n}: {why}" for n, why in out]


def fetch(
    record_path: Path,
    *,
    repo: Path = REPO,
    env: Mapping[str, str] | None = None,
    opener: Callable[[str], IO[bytes]] = _urlopen,
) -> Outcome:
    env = os.environ if env is None else env
    record = load_record(record_path, repo=repo)
    files: dict[str, str] = record["files"]
    target = repo / record["target"]
    if target.exists():
        if not target.is_dir():
            raise DepositRefused(f"target {record['target']} exists and is not a folder")
        if any(target.iterdir()):
            differences = folder_differences(target, files)
            if not differences:
                return Outcome("present", target, len(files))
            raise DepositRefused(
                f"target {record['target']} already holds a folder that differs from the record "
                f"({len(differences)} difference(s), first {differences[0]}); "
                "remove it to fetch again"
            )
    archive = ensure_archive(record, repo, env=env, opener=opener)
    verify_archive(archive, files)
    _unpack(archive, files, target)
    return Outcome("unpacked", target, len(files))


# The pre-upload check and the archive the operator uploads.


def _strings(value: Any) -> Iterator[tuple[str, str]]:
    """Every (kind, text) in a JSON value: each object key as a field, each string as text."""
    if isinstance(value, dict):
        for k, v in value.items():
            yield "field", str(k)
            yield "text", str(k)
            yield from _strings(v)
    elif isinstance(value, list):
        for v in value:
            yield from _strings(v)
    elif isinstance(value, str):
        yield "text", value


def _path_form(text: str) -> str:
    return re.sub(r"[\\/]+", "/", text).lower()


def _provider_key_values(env: Mapping[str, str]) -> dict[str, str]:
    """The provider key variables pi-ai reads that are set here, by name (generated by make api)."""
    names: set[str] = set()
    keys = json.loads((REPO / PROVIDER_KEYS).read_text(encoding="utf-8"))
    for variables in keys["providers"].values():
        names.update(variables)
    return {n: env[n] for n in sorted(names) if len(env.get(n, "").strip()) >= 8}


def _home_form() -> str | None:
    home = _path_form(str(Path.home())).rstrip("/")
    # A home of one segment ("/root", "c:") would match too much to be a sign of anything.
    return home if home.count("/") >= 2 else None


def _check_cassette(
    name: str,
    data: bytes,
    prefix: str,
    benchmark: str,
    keys: Mapping[str, str],
    home: str | None,
) -> str | None:
    """Why one file may not be deposited, or None. Never quotes what it found."""
    if not CASSETTE_NAME.match(name):
        return f"{name}: not a cassette (a cassette is <64 hex>.json at the folder's top)"
    try:
        body = json.loads(data.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return f"{name}: not a cassette (not UTF-8 JSON)"
    if not isinstance(body, dict) or body.get("key") != name[:-5]:
        return f"{name}: not a cassette (its key is not its file name)"
    context = body.get("context")
    item = context.get("item") if isinstance(context, dict) else None
    if not isinstance(item, str) or not item.startswith(prefix + "/") or item == prefix + "/":
        return (
            f"{name}: its context item is not an item of benchmark {benchmark} "
            f"(expected {prefix}/<id>); only benchmark content is deposited, never dogfood"
        )
    for kind, text in _strings(body):
        if kind == "field":
            if re.sub(r"[-_]", "", text.lower()) in CREDENTIAL_FIELDS:
                return f"{name}: holds a credential field"
            continue
        for variable, value in keys.items():
            if value in text:
                return f"{name}: holds the value of {variable} (a provider key)"
        for shape, pattern in KEY_PATTERNS.items():
            if pattern.search(text):
                return f"{name}: holds a provider key (shape {shape})"
        path = _path_form(text)
        for marker in DOGFOOD_MARKERS:
            if marker in path:
                return f"{name}: holds dogfood content (marker {marker})"
        if home is not None and home in path:
            return f"{name}: holds dogfood content (the operator's home path)"
    return None


def pre_upload_check(
    folder: Path,
    config: Mapping[str, Any],
    *,
    env: Mapping[str, str],
) -> dict[str, str]:
    """The folder's files with their sha256, refused unless each is a clean cassette of the run."""
    if not folder.is_dir() or not any(folder.iterdir()):
        raise DepositRefused(f"{folder} holds no cassettes")
    benchmark = config.get("benchmark")
    if not isinstance(benchmark, str):
        raise DepositRefused(f"config {config.get('name')} names no benchmark")
    prefix = ITEM_PREFIX.get(benchmark, benchmark)
    keys = _provider_key_values(env)
    home = _home_form()
    listed: dict[str, str] = {}
    problems: list[str] = []
    for name in _folder_files(folder):
        data = (folder / name).read_bytes()
        problem = _check_cassette(name, data, prefix, benchmark, keys, home)
        if problem is not None:
            problems.append(problem)
        listed[name] = hashlib.sha256(data).hexdigest()
    if problems:
        shown = "\n  ".join(problems[:20])
        more = f"\n  and {len(problems) - 20} more" if len(problems) > 20 else ""
        raise DepositRefused(
            f"the pre-upload check refuses {len(problems)} file(s) of {folder}:\n  {shown}{more}"
        )
    return listed


def build_archive(folder: Path, names: Sequence[str], out: Path) -> None:
    """A byte-stable tar.gz of the named files: sorted, mtime 0, owner 0, mode 0644, gzip mtime 0"""
    out.parent.mkdir(parents=True, exist_ok=True)
    part = out.with_name(out.name + ".part")
    with (
        part.open("wb") as raw,
        gzip.GzipFile(filename="", mode="wb", fileobj=raw, compresslevel=9, mtime=0) as gz,
        tarfile.open(fileobj=gz, mode="w", format=tarfile.PAX_FORMAT) as tar,
    ):
        for name in sorted(names):
            data = (folder / name).read_bytes()
            info = tarfile.TarInfo(name)
            info.size = len(data)
            info.mtime = 0
            info.mode = 0o644
            info.uid = info.gid = 0
            info.uname = info.gname = ""
            tar.addfile(info, io.BytesIO(data))
    part.replace(out)


def pack(
    *,
    config: Path,
    model: str,
    commit: str,
    environment: str,
    record_id: str,
    doi: str,
    license: str,
    repo: Path = REPO,
    env: Mapping[str, str] | None = None,
) -> tuple[Path, dict[str, Any]]:
    """The pre-upload check, then the archive and its record in .engram/deposits/<run>/."""
    env = os.environ if env is None else env
    rel = config.resolve().relative_to(repo.resolve()).as_posix()
    run = _run_config(repo, rel)
    target = run_cassette_path(run, model)
    folder = repo / target
    listed = pre_upload_check(folder, run, env=env)
    out = repo / ".engram/deposits" / run["name"]
    archive = out / f"{run['name']}-cassettes.tar.gz"
    record: dict[str, Any] = {
        "schema": SCHEMA,
        "run": run["name"],
        "config": rel,
        "model": model,
        "commit": commit,
        "zenodo": {"environment": environment, "record_id": record_id, "doi": doi},
        "license": license,
        "archive": {"file": archive.name, "sha256": "0" * 64},
        "target": target,
        "files": dict(sorted(listed.items())),
    }
    validate_record(record, repo)  # every field but the archive's sha256, before writing anything
    build_archive(folder, sorted(listed), archive)
    record["archive"]["sha256"] = _sha256_file(archive)
    verify_archive(archive, listed)
    with (out / f"{run['name']}.json").open("w", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(record, indent=2, ensure_ascii=False) + "\n")
    return archive, record


# The command line.


def _shown(path: Path) -> str:
    """A path as the repository names it, so nothing printed carries the operator's home."""
    try:
        return path.resolve().relative_to(REPO.resolve()).as_posix()
    except ValueError:
        return path.name


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0] if __doc__ else None)
    sub = parser.add_subparsers(dest="command", required=True)
    f = sub.add_parser("fetch", help="fetch a deposit into its run's cassette path")
    f.add_argument("--record", type=Path, required=True)
    c = sub.add_parser("check", help="compare a present cassette folder with its record")
    c.add_argument("--record", type=Path, required=True)
    p = sub.add_parser("pack", help="pre-upload check, then the archive and its record")
    p.add_argument("--config", type=Path, required=True)
    p.add_argument("--model", required=True)
    p.add_argument("--commit", required=True)
    p.add_argument("--environment", choices=sorted(ENVIRONMENTS), required=True)
    p.add_argument("--record-id", required=True)
    p.add_argument("--doi", required=True)
    p.add_argument("--license", required=True)
    args = parser.parse_args(argv)
    try:
        if args.command == "fetch":
            outcome = fetch(args.record)
            how = "already present, left as it is" if outcome.status == "present" else "unpacked"
            print(f"{outcome.files} cassette files {how} in {_shown(outcome.target)}")
        elif args.command == "check":
            record = load_record(args.record)
            differences = folder_differences(REPO / record["target"], record["files"])
            for line in differences:
                print(line)
            if differences:
                return 1
            print(f"{len(record['files'])} cassette files match {record['target']}")
        else:
            archive, record = pack(
                config=args.config,
                model=args.model,
                commit=args.commit,
                environment=args.environment,
                record_id=args.record_id,
                doi=args.doi,
                license=args.license,
            )
            print(f"pre-upload check passed: {len(record['files'])} cassette files")
            print(f"archive {_shown(archive)} sha256 {record['archive']['sha256']}")
            print(f"record {_shown(archive.parent / (record['run'] + '.json'))}")
    except DepositRefused as e:
        print(f"fetch_cassettes: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
