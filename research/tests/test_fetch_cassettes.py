"""Card DEPOSIT: a live run's cassettes deposited on Zenodo and fetched back by sha256.

Every test is offline (ENGRAM_OFFLINE=1 or an injected opener standing in for
the download): each builds a throwaway repository root with a run config, a
cassette folder and a local archive, and never reaches Zenodo. The refusals of
step 1 are each checked to write nothing into the target; the pre-upload check
of the procedure (docs/conventions/deposit.md) is checked to refuse a provider
key and dogfood content (AGENTS.md rule 12) without printing what it found.
"""

from __future__ import annotations

import base64
import hashlib
import io
import json
import os
import subprocess
import tarfile
import urllib.parse
from collections.abc import Callable, Mapping
from pathlib import Path
from typing import Any

import pytest

from scripts import fetch_cassettes as fc
from scripts.results_io import REPO

OFFLINE = {"ENGRAM_OFFLINE": "1"}
MODEL = "openrouter/acme/model-x:free"
TARGET = ".engram/runs/run-a-live/openrouter/acme/model-x_free/cassettes"
RECORD_ID = "1234567"


def _sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _cassette(n: int, item: str = "gatemem/ckpt_1", reply: str = "ok") -> tuple[str, bytes]:
    key = _sha(f"call-{n}".encode())
    body = {
        "key": key,
        "context": {"item": item, "condition": "C5", "preset": "medium", "store": "fake"},
        "request": {"model": MODEL, "messages": [{"role": "user", "content": f"question {n}"}]},
        "response": {"text": reply, "usage": {"input": 3, "output": 1}},
    }
    return f"{key}.json", (json.dumps(body, indent=2) + "\n").encode()


def _repo(tmp_path: Path, config: Mapping[str, Any] | None = None) -> Path:
    repo = tmp_path / "repo"
    (repo / "research/configs").mkdir(parents=True)
    (repo / ".engram").mkdir()
    body = dict(config or {"name": "run-a", "benchmark": "gatemem", "model": "prereg/M1"})
    (repo / "research/configs/run-a.json").write_text(json.dumps(body), encoding="utf-8")
    return repo


def _folder(root: Path, files: Mapping[str, bytes]) -> Path:
    root.mkdir(parents=True, exist_ok=True)
    for name, data in files.items():
        (root / name).parent.mkdir(parents=True, exist_ok=True)
        (root / name).write_bytes(data)
    return root


def _files(n: int = 3) -> dict[str, bytes]:
    return dict(_cassette(i) for i in range(n))


def _tar(members: Mapping[str, bytes], *, symlink: str | None = None) -> bytes:
    """A tar.gz built by hand, so a test can name members the packer never would."""
    out = io.BytesIO()
    with tarfile.open(fileobj=out, mode="w:gz") as tar:
        for name, data in members.items():
            info = tarfile.TarInfo(name)
            info.size = len(data)
            tar.addfile(info, io.BytesIO(data))
        if symlink is not None:
            link = tarfile.TarInfo(symlink)
            link.type = tarfile.SYMTYPE
            link.linkname = "/etc/passwd"
            tar.addfile(link)
    return out.getvalue()


def _record(
    repo: Path,
    payload: bytes,
    listed: Mapping[str, str],
    *,
    target: str = TARGET,
    place: bool = True,
    **overrides: Any,
) -> Path:
    """A deposit record for run-a, its archive placed where a download would land."""
    record: dict[str, Any] = {
        "schema": fc.SCHEMA,
        "run": "run-a",
        "config": "research/configs/run-a.json",
        "model": MODEL,
        "commit": "0" * 40,
        "zenodo": {
            "environment": "production",
            "record_id": RECORD_ID,
            "doi": f"10.5281/zenodo.{RECORD_ID}",
        },
        "license": fc.LICENCE,
        "third_party": fc.THIRD_PARTY,
        "archive": {
            "file": "run-a-cassettes.tar.gz",
            "sha256": _sha(payload),
            "size": len(payload),
        },
        "target": target,
        "files": dict(sorted(listed.items())),
    }
    record.update(overrides)
    path = repo / "research/configs/deposits/run-a.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(record, indent=2), encoding="utf-8")
    if place:
        dest = repo / ".engram/upstream/zenodo/production" / RECORD_ID / "run-a-cassettes.tar.gz"
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(payload)
    return path


def _listed(files: Mapping[str, bytes]) -> dict[str, str]:
    return {name: _sha(data) for name, data in files.items()}


def _refused(record: Path, repo: Path, match: str, env: Mapping[str, str] = OFFLINE) -> None:
    with pytest.raises(fc.DepositRefused, match=match):
        fc.fetch(record, repo=repo, env=env)
    assert not (repo / ".engram/runs").exists(), "a refused fetch wrote toward the target"


# Step 1: the fetch.


def test_a_fetch_whose_files_all_match_unpacks_them_into_the_runs_cassette_path(
    tmp_path: Path,
) -> None:
    repo = _repo(tmp_path)
    files = _files()
    record = _record(repo, _tar(files), _listed(files))
    outcome = fc.fetch(record, repo=repo, env=OFFLINE)
    assert outcome.status == "unpacked"
    assert outcome.files == 3
    target = repo / TARGET
    assert sorted(p.name for p in target.iterdir()) == sorted(files)
    for name, data in files.items():
        assert (target / name).read_bytes() == data
    assert not any(target.parent.glob("*.fetch-*"))


def test_an_archive_the_packer_built_round_trips_through_the_fetch(tmp_path: Path) -> None:
    repo = _repo(tmp_path)
    files = _files(4)
    source = _folder(tmp_path / "source", files)
    archive = tmp_path / "a.tar.gz"
    fc.build_archive(source, sorted(files), archive)
    record = _record(repo, archive.read_bytes(), _listed(files))
    assert fc.fetch(record, repo=repo, env=OFFLINE).status == "unpacked"
    assert fc.folder_differences(repo / TARGET, _listed(files)) == []


def test_the_packer_stamps_no_time_owner_or_mode_of_the_machine(tmp_path: Path) -> None:
    files = _files(2)
    source = _folder(tmp_path / "source", files)
    for p in source.iterdir():
        os.utime(p, (1_700_000_000, 1_700_000_000))
    out = tmp_path / "a.tar.gz"
    fc.build_archive(source, sorted(files), out)
    data = out.read_bytes()
    assert data[:3] == b"\x1f\x8b\x08"
    assert data[4:8] == b"\0\0\0\0", "gzip header carries a time"
    assert data[3] & 0x08 == 0, "gzip header carries a file name"
    with tarfile.open(out, mode="r:gz") as tar:
        members = tar.getmembers()
    assert [m.name for m in members] == sorted(files)
    for m in members:
        assert (m.mtime, m.uid, m.gid, m.uname, m.gname, m.mode) == (0, 0, 0, "", "", 0o644)


def test_the_packer_writes_the_same_bytes_twice(tmp_path: Path) -> None:
    files = _files(5)
    source = _folder(tmp_path / "source", files)
    one, two = tmp_path / "one.tar.gz", tmp_path / "two.tar.gz"
    fc.build_archive(source, sorted(files), one)
    (source / sorted(files)[0]).touch()  # a newer mtime must not reach the archive
    fc.build_archive(source, sorted(files), two)
    assert one.read_bytes() == two.read_bytes()


def test_an_existing_complete_folder_is_left_as_it_is(tmp_path: Path) -> None:
    repo = _repo(tmp_path)
    files = _files()
    target = _folder(repo / TARGET, files)
    before = {p.name: p.stat().st_mtime_ns for p in target.iterdir()}
    # No archive is placed: a complete folder needs none, and none is fetched.
    record = _record(repo, b"never read", _listed(files), place=False)
    outcome = fc.fetch(record, repo=repo, env=OFFLINE)
    assert outcome.status == "present"
    assert {p.name: p.stat().st_mtime_ns for p in target.iterdir()} == before
    assert not (repo / ".engram/upstream").exists()


def test_an_existing_folder_that_differs_is_refused_and_left_untouched(tmp_path: Path) -> None:
    repo = _repo(tmp_path)
    files = _files()
    first = sorted(files)[0]
    target = _folder(repo / TARGET, {first: files[first]})
    record = _record(repo, _tar(files), _listed(files))
    with pytest.raises(fc.DepositRefused, match="already holds"):
        fc.fetch(record, repo=repo, env=OFFLINE)
    assert [p.name for p in target.iterdir()] == [first]


def test_an_empty_existing_folder_is_filled(tmp_path: Path) -> None:
    # A live run that died before its first call leaves an empty folder (runner/src/live.ts).
    repo = _repo(tmp_path)
    files = _files()
    (repo / TARGET).mkdir(parents=True)
    record = _record(repo, _tar(files), _listed(files))
    assert fc.fetch(record, repo=repo, env=OFFLINE).status == "unpacked"
    assert fc.folder_differences(repo / TARGET, _listed(files)) == []


def test_a_file_whose_sha256_differs_is_refused_before_anything_is_written(
    tmp_path: Path,
) -> None:
    repo = _repo(tmp_path)
    files = _files()
    listed = _listed(files)
    listed[sorted(files)[1]] = "f" * 64
    _refused(_record(repo, _tar(files), listed), repo, "sha256 differs")


def test_a_file_missing_from_the_archive_is_refused(tmp_path: Path) -> None:
    repo = _repo(tmp_path)
    files = _files()
    missing = sorted(files)[2]
    archive = _tar({k: v for k, v in files.items() if k != missing})
    _refused(_record(repo, archive, _listed(files)), repo, "missing from the archive")


def test_a_file_the_list_does_not_name_is_refused(tmp_path: Path) -> None:
    repo = _repo(tmp_path)
    files = _files()
    extra = dict(files)
    extra["notes.txt"] = b"not listed"
    _refused(_record(repo, _tar(extra), _listed(files)), repo, "not in the record's list")


@pytest.mark.parametrize(
    "name",
    ["/etc/cron.d/x.json", "../escape.json", "sub/../../escape.json", "C:/x.json", "a\\..\\b.json"],
)
def test_an_archive_member_with_an_absolute_path_or_dotdot_is_refused(
    tmp_path: Path, name: str
) -> None:
    repo = _repo(tmp_path)
    files = _files()
    bad = dict(files)
    bad[name] = b"{}"
    _refused(_record(repo, _tar(bad), _listed(files)), repo, "unsafe member")


def test_an_archive_member_that_is_a_link_is_refused(tmp_path: Path) -> None:
    repo = _repo(tmp_path)
    files = _files()
    archive = _tar(files, symlink="link.json")
    _refused(_record(repo, archive, _listed(files)), repo, "not a regular file")


def test_a_duplicated_archive_member_is_refused(tmp_path: Path) -> None:
    repo = _repo(tmp_path)
    files = _files()
    out = io.BytesIO()
    with tarfile.open(fileobj=out, mode="w:gz") as tar:
        for name, data in [*files.items(), (sorted(files)[0], b"second copy")]:
            info = tarfile.TarInfo(name)
            info.size = len(data)
            tar.addfile(info, io.BytesIO(data))
    _refused(_record(repo, out.getvalue(), _listed(files)), repo, "more than once")


def test_an_archive_whose_sha256_differs_from_the_record_is_refused(tmp_path: Path) -> None:
    repo = _repo(tmp_path)
    files = _files()
    record = _record(repo, _tar(files), _listed(files))
    archive = repo / ".engram/upstream/zenodo/production" / RECORD_ID / "run-a-cassettes.tar.gz"
    archive.write_bytes(_tar(_files(2)))
    _refused(record, repo, r"archive .* sha256")


@pytest.mark.parametrize(
    "target",
    [
        "research/results/cassettes",
        "fixtures/cassettes/run-a",
        ".engram/../outside/cassettes",
        "../outside/cassettes",
        ".engram",
    ],
)
def test_a_target_outside_engram_is_refused(tmp_path: Path, target: str) -> None:
    repo = _repo(tmp_path)
    files = _files()
    record = _record(repo, _tar(files), _listed(files), target=target)
    with pytest.raises(fc.DepositRefused, match="target"):
        fc.fetch(record, repo=repo, env=OFFLINE)
    assert not (repo / target).exists() or target == ".engram"
    assert not (repo / ".engram/runs").exists()


def test_a_target_that_is_not_the_runs_cassette_path_is_refused(tmp_path: Path) -> None:
    repo = _repo(tmp_path)
    files = _files()
    other = ".engram/runs/run-b-live/openrouter/acme/model-x_free/cassettes"
    record = _record(repo, _tar(files), _listed(files), target=other)
    with pytest.raises(fc.DepositRefused, match="is not the run's cassette path"):
        fc.fetch(record, repo=repo, env=OFFLINE)
    assert not (repo / ".engram/runs").exists()


HEX = "ab" * 32


@pytest.mark.parametrize(
    "names",
    [
        ["A.json", "a.json"],  # one file on a case-insensitive disk
        ["a.json.", "a.json"],  # Windows drops the trailing dot
        ["nul"],  # a reserved device name on Windows
        ["x", "x/y"],  # a file and a folder of one name
        [f"sub/{HEX}.json"],  # nested: the runner reads the folder's top only
        [f"{HEX.upper()}.json"],  # the key is lowercase hex
        [f"{HEX}.JSON"],
        [f"{HEX}.json\n"],  # "$" alone would match before a trailing newline
    ],
)
def test_a_listed_name_that_is_not_a_flat_cassette_name_is_refused(
    tmp_path: Path, names: list[str]
) -> None:
    repo = _repo(tmp_path)
    files = {n: f"body of {n}".encode() for n in names}
    _refused(_record(repo, _tar(files), _listed(files)), repo, "field 'files'")


def test_the_unpacked_folder_is_checked_again_and_removed_when_it_differs(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    repo = _repo(tmp_path)
    files = _files()
    record = _record(repo, _tar(files), _listed(files))
    monkeypatch.setattr(fc, "folder_differences", lambda folder, listed: ["x.json: missing"])
    _refused(record, repo, "unpacked folder differs")


def test_a_disk_error_while_unpacking_is_a_clean_refusal(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    repo = _repo(tmp_path)
    files = _files()
    record = _record(repo, _tar(files), _listed(files))

    def refuse(self: Path, target: Any) -> Path:
        raise PermissionError("the disk said no")

    monkeypatch.setattr(Path, "replace", refuse)
    _refused(record, repo, "unpacking into cassettes failed")


def test_a_listed_path_that_is_unsafe_is_refused_when_the_record_is_read(tmp_path: Path) -> None:
    repo = _repo(tmp_path)
    files = _files()
    listed = _listed(files)
    listed["../x.json"] = "a" * 64
    _refused(_record(repo, _tar(files), listed), repo, "unsafe path")


# The download: the only network the script uses, stood in for by an opener.


def _opener(payload: bytes, calls: list[str]) -> Callable[[str], io.BytesIO]:
    def open_url(url: str) -> io.BytesIO:
        calls.append(url)
        return io.BytesIO(payload)

    return open_url


def test_a_missing_archive_is_downloaded_once_from_the_records_doi_and_checked(
    tmp_path: Path,
) -> None:
    repo = _repo(tmp_path)
    files = _files()
    archive = _tar(files)
    record = _record(repo, archive, _listed(files), place=False)
    calls: list[str] = []
    outcome = fc.fetch(record, repo=repo, env={}, opener=_opener(archive, calls))
    assert outcome.status == "unpacked"
    assert calls == [
        f"https://zenodo.org/records/{RECORD_ID}/files/run-a-cassettes.tar.gz?download=1"
    ]
    stored = repo / ".engram/upstream/zenodo/production" / RECORD_ID / "run-a-cassettes.tar.gz"
    assert stored.read_bytes() == archive
    # A second fetch of a removed folder reads the archive already present.
    for p in (repo / TARGET).iterdir():
        p.unlink()
    (repo / TARGET).rmdir()
    fc.fetch(record, repo=repo, env={}, opener=_opener(b"", calls))
    assert len(calls) == 1


def test_a_download_whose_sha256_differs_leaves_nothing(tmp_path: Path) -> None:
    repo = _repo(tmp_path)
    files = _files()
    record = _record(repo, _tar(files), _listed(files), place=False)
    folder = repo / ".engram/upstream/zenodo/production" / RECORD_ID
    with pytest.raises(fc.DepositRefused, match=r"download .* sha256"):
        fc.fetch(record, repo=repo, env={}, opener=_opener(b"tampered", []))
    assert list(folder.iterdir()) == []


def test_a_download_longer_than_the_records_size_is_cut_off_and_leaves_nothing(
    tmp_path: Path,
) -> None:
    repo = _repo(tmp_path)
    files = _files()
    archive = _tar(files)
    record = _record(repo, archive, _listed(files), place=False)
    folder = repo / ".engram/upstream/zenodo/production" / RECORD_ID
    with pytest.raises(fc.DepositRefused, match="more than the record's"):
        fc.fetch(record, repo=repo, env={}, opener=_opener(archive + b"\0" * (2 << 20), []))
    assert list(folder.iterdir()) == []
    assert not (repo / ".engram/runs").exists()


def test_offline_a_missing_archive_is_refused_without_a_download(tmp_path: Path) -> None:
    repo = _repo(tmp_path)
    files = _files()
    record = _record(repo, _tar(files), _listed(files), place=False)
    calls: list[str] = []
    with pytest.raises(fc.DepositRefused, match="ENGRAM_OFFLINE=1"):
        fc.fetch(record, repo=repo, env=OFFLINE, opener=_opener(b"", calls))
    assert calls == []
    assert not (repo / TARGET).exists()


def test_a_sandbox_record_is_fetched_from_the_sandbox_and_needs_a_test_doi(
    tmp_path: Path,
) -> None:
    repo = _repo(tmp_path)
    files = _files()
    archive = _tar(files)
    sandbox = {"environment": "sandbox", "record_id": "42", "doi": "10.5072/zenodo.42"}
    record = _record(repo, archive, _listed(files), place=False, zenodo=sandbox)
    calls: list[str] = []
    fc.fetch(record, repo=repo, env={}, opener=_opener(archive, calls))
    assert calls == [
        "https://sandbox.zenodo.org/records/42/files/run-a-cassettes.tar.gz?download=1"
    ]
    assert (repo / ".engram/upstream/zenodo/sandbox/42/run-a-cassettes.tar.gz").exists()


@pytest.mark.parametrize(
    "zenodo",
    [
        {"environment": "production", "record_id": RECORD_ID, "doi": "10.5281/zenodo.7654321"},
        {"environment": "production", "record_id": RECORD_ID, "doi": "10.5072/zenodo.1234567"},
        {"environment": "elsewhere", "record_id": RECORD_ID, "doi": "10.5281/zenodo.1234567"},
        {"environment": "production", "record_id": "12/34", "doi": "10.5281/zenodo.12/34"},
    ],
)
def test_a_record_whose_doi_does_not_name_its_record_is_refused(
    tmp_path: Path, zenodo: dict[str, str]
) -> None:
    repo = _repo(tmp_path)
    files = _files()
    record = _record(repo, _tar(files), _listed(files), zenodo=zenodo)
    _refused(record, repo, "field 'zenodo'")


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("schema", "engram-deposit/0"),
        ("run", "run-b"),
        ("commit", "pending"),
        ("commit", "0" * 40 + "\n"),
        ("license", ""),
        ("archive", {"file": "../a.tar.gz", "sha256": "a" * 64}),
        ("archive", {"file": "a.zip", "sha256": "a" * 64, "size": 1}),
        ("archive", {"file": "a.tar.gz\n", "sha256": "a" * 64, "size": 1}),
        ("archive", {"file": "a.tar.gz", "sha256": "a" * 64 + "\n", "size": 1}),
        ("archive", {"file": "a.tar.gz", "sha256": "a" * 64}),
        ("archive", {"file": "a.tar.gz", "sha256": "a" * 64, "size": 0}),
        ("files", {}),
    ],
)
def test_a_malformed_record_is_refused(tmp_path: Path, field: str, value: Any) -> None:
    repo = _repo(tmp_path)
    files = _files()
    record = _record(repo, _tar(files), _listed(files), **{field: value})
    _refused(record, repo, f"field '{field}'")


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("license", "<LICENCE>"),
        ("license", "LICENCE-THE-LEAD-NAMES"),
        ("license", "CC-BY-SA-4.0"),
        ("third_party", None),
        ("third_party", {"statement": "anything", "benchmarks": fc.BENCHMARK_LICENCES}),
        ("third_party", {"statement": fc.THIRD_PARTY_STATEMENT, "benchmarks": {}}),
        ("model", "scripted/scripted-1"),
    ],
)
def test_a_production_record_carries_the_leads_licence_and_no_scripted_model(
    tmp_path: Path, field: str, value: Any
) -> None:
    repo = _repo(tmp_path)
    files = _files()
    record = _record(repo, _tar(files), _listed(files), **{field: value})
    # A scripted model's record would also name another target; give it its own.
    if field == "model":
        data = json.loads(record.read_text(encoding="utf-8"))
        data["target"] = ".engram/runs/run-a-live/scripted/scripted-1/cassettes"
        record.write_text(json.dumps(data), encoding="utf-8")
    _refused(record, repo, f"field '{field}'")


def test_the_statement_gives_the_files_cc_by_and_zenodos_metadata_cc0() -> None:
    """Card LD3: Zenodo publishes every record's metadata under CC0 (its General Policies),
    so the statement licenses the deposited files, not the metadata, and says so."""
    statement = fc.THIRD_PARTY_STATEMENT
    assert statement.startswith(
        "CC-BY-4.0 covers this project's own material in the deposited files"
    )
    assert (
        "metadata on Zenodo (its title, description, creators and keywords) is CC0, "
        "except for email addresses"
    ) in statement
    assert "https://about.zenodo.org/policies" in statement
    assert "under its Apache-2.0 licence" in statement
    assert "stay under their sources' licences and terms" in statement


def test_a_sandbox_record_may_carry_any_licence_and_a_scripted_model(tmp_path: Path) -> None:
    repo = _repo(tmp_path)
    files = _files()
    archive = _tar(files)
    sandbox = {"environment": "sandbox", "record_id": "42", "doi": "10.5072/zenodo.42"}
    target = ".engram/runs/run-a-live/scripted/scripted-1/cassettes"
    record = _record(
        repo,
        archive,
        _listed(files),
        place=False,
        zenodo=sandbox,
        license="anything",
        third_party=None,
        model="scripted/scripted-1",
        target=target,
    )
    fc.fetch(record, repo=repo, env={}, opener=_opener(archive, []))
    assert fc.folder_differences(repo / target, _listed(files)) == []


def test_the_benchmark_licences_are_those_pins_md_records() -> None:
    pins = (REPO / "packages/bench/PINS.md").read_text(encoding="utf-8")
    rows = {
        line.split("|")[1].strip(): line.split("|")[5].strip()
        for line in pins.splitlines()
        if line.startswith("| ") and line.count("|") > 6
    }
    named = {
        "gatemem": "GateMem",
        "mem-inv-bench": "MEM-INV-Bench",
        "longmemeval": "LongMemEval",
        "merit": "MERIT",
        "tau2": "tau2-bench",
        "memoryagentbench": "MemoryAgentBench",
    }
    for key, name in named.items():
        ours = fc.BENCHMARK_LICENCES[key].split(": ", 1)[1]
        assert rows[name].startswith(ours.split(" (")[0].split(";")[0]), key
    assert "CC-BY-4.0 (dataset card)" in rows["GateMem"]


def test_a_record_naming_a_key_twice_is_refused(tmp_path: Path) -> None:
    repo = _repo(tmp_path)
    files = _files()
    record = _record(repo, _tar(files), _listed(files))
    text = record.read_text(encoding="utf-8")
    first = sorted(files)[0]
    line = f'"{first}": "{_sha(files[first])}"'
    record.write_text(text.replace(line, f"{line},\n    {line}", 1), encoding="utf-8")
    _refused(record, repo, "twice")


# The run's cassette path, computed as the runner computes it.


def test_the_cassette_path_follows_the_runner_colon_mapping_and_upstream_pin(
    tmp_path: Path,
) -> None:
    pin = {"answer": {"order": ["wafer/us"], "allow_fallbacks": False}}
    config = {"name": "run-a", "benchmark": "gatemem", "openrouter_provider": pin}
    folder = (
        "cassettes-upstream-"
        + _sha(json.dumps(pin, sort_keys=True, separators=(",", ":")).encode())[:12]
    )
    assert fc.run_cassette_path(config, MODEL) == (
        f".engram/runs/run-a-live/openrouter/acme/model-x_free/{folder}"
    )
    with pytest.raises(fc.DepositRefused, match="safe directory"):
        fc.run_cassette_path(config, "openrouter/acme/../x")
    with pytest.raises(fc.DepositRefused, match="provider/model-id"):
        fc.run_cassette_path(config, "no-provider")


REPLAY_MODELS = (
    "openrouter/nvidia/nemotron-3-ultra-550b-a55b:free",
    "openrouter/deepseek/deepseek-v4-pro-0813",
    "openai/gpt-6.1-terra",
)


def test_the_cassette_path_is_the_one_the_runners_replay_reads(tmp_path: Path) -> None:
    """The whole path, prefix and colon mapping included, comes from the runner's own replayConfig.

    For each pilot config and model, one cassette is placed at the path the
    script computes, in a scratch repository root; packages/runner/src/live.ts's
    replayConfig, the function `make run ... REPLAY=1` calls, must then find
    cassettes there and name that same folder. A runner whose path differs
    answers "no recorded cassettes", and the test fails.
    """
    configs = sorted((REPO / "research/configs").glob("pilot-h*.json"))
    runs = [c for c in configs if "suite" not in json.loads(c.read_text(encoding="utf-8"))]
    assert runs, "no pilot run config found"
    root = tmp_path / "repo"
    cases = []
    for path in runs:
        config = json.loads(path.read_text(encoding="utf-8"))
        for model in REPLAY_MODELS:
            folder = root / fc.run_cassette_path(config, model)
            folder.mkdir(parents=True, exist_ok=True)
            (folder / ("0" * 64 + ".json")).write_text("{}", encoding="utf-8")
            cases.append(
                {"config": path.relative_to(REPO).as_posix(), "model": model, "py": str(folder)}
            )
    script = (
        "import { replayConfig } from './packages/runner/src/live.ts';"
        "import { readFileSync } from 'node:fs';"
        "const [cases, repo] = [JSON.parse(process.argv[1]), process.argv[2]];"
        "const out = cases.map(({ config, model }) => {"
        "  try {"
        "    const c = JSON.parse(readFileSync(config, 'utf8'));"
        "    return replayConfig(c, { model, repo }).cassettes;"
        "  } catch (e) { return `refused: ${e.message}`; }"
        "});"
        "console.log(JSON.stringify(out));"
    )
    done = subprocess.run(
        ["node", "--input-type=module", "-e", script, json.dumps(cases), str(root)],
        cwd=REPO,
        check=True,
        capture_output=True,
        text=True,
    )
    runner = json.loads(done.stdout.strip().splitlines()[-1])
    assert len(runner) == len(cases) == len(runs) * len(REPLAY_MODELS)
    for case, got in zip(cases, runner, strict=True):
        assert not got.startswith("refused"), (case, got)
        assert Path(got).resolve() == Path(case["py"]).resolve(), case


# Step 3: the committed records.


def test_every_committed_record_is_well_formed_and_matches_its_folder_when_present() -> None:
    records = sorted((REPO / "research/configs/deposits").glob("*.json"))
    for path in records:
        record = fc.load_record(path, repo=REPO)
        assert fc.committed_record_problems(record, REPO) == [], path
        target = REPO / record["target"]
        if target.exists():
            assert fc.folder_differences(target, record["files"]) == [], path


def _git(*args: str) -> str:
    done = subprocess.run(["git", *args], cwd=REPO, capture_output=True, text=True, check=True)
    return done.stdout.strip()


def _scratch_git(root: Path) -> Callable[..., str]:
    """git in a throwaway repository, the user's and the system's config left out."""
    (root / "gitconfig").write_text("", encoding="utf-8")
    env = {
        **os.environ,
        "GIT_CONFIG_GLOBAL": str(root / "gitconfig"),
        "GIT_CONFIG_NOSYSTEM": "1",
    }
    repo = root / "g"
    repo.mkdir()

    def git(*args: str) -> str:
        done = subprocess.run(
            ["git", "-c", "user.name=t", "-c", "user.email=t@example.invalid", *args],
            cwd=repo,
            env=env,
            capture_output=True,
            text=True,
            check=True,
        )
        return done.stdout.strip()

    git("init", "-q", "-b", "trunk")
    return git


def _commit(git: Callable[..., str], message: str) -> str:
    git("commit", "-q", "--allow-empty", "-m", message)
    return git("rev-parse", "HEAD")


def test_a_committed_record_cites_a_commit_on_main_and_is_production(tmp_path: Path) -> None:
    git = _scratch_git(tmp_path)
    repo = tmp_path / "g"
    on_main = _commit(git, "results, squash-merged")
    git("branch", "main")
    git("checkout", "-q", "-b", "pilot")
    on_branch = _commit(git, "the pilot branch's own results commit")
    # The pilot's own pull request: HEAD holds both commits, main only the first.
    assert fc.history_ref(repo) == ("refs/heads/main", None)
    record = {"zenodo": {"environment": "production"}, "commit": on_main}
    assert fc.committed_record_problems(record, repo) == []
    early = {"zenodo": {"environment": "production"}, "commit": on_branch}
    assert fc.committed_record_problems(early, repo) == [
        f"commit {on_branch} is not on refs/heads/main; cite the results' squash commit on main"
    ]
    absent = {"zenodo": {"environment": "production"}, "commit": "f" * 40}
    assert len(fc.committed_record_problems(absent, repo)) == 1
    sandbox = {"zenodo": {"environment": "sandbox"}, "commit": on_main}
    assert fc.committed_record_problems(sandbox, repo) == ["a sandbox record is never committed"]
    # origin/main, when the clone has it, is the ref checked first.
    git("update-ref", "refs/remotes/origin/main", on_branch)
    assert fc.history_ref(repo) == ("refs/remotes/origin/main", None)
    assert fc.committed_record_problems(early, repo) == []


def test_without_a_main_ref_the_commit_is_checked_against_head_with_a_note(
    tmp_path: Path,
) -> None:
    git = _scratch_git(tmp_path)
    repo = tmp_path / "g"
    first = _commit(git, "one")
    ref, note = fc.history_ref(repo)
    assert ref == "HEAD"
    assert note is not None and "HEAD only" in note
    assert fc.commit_on_history(first, repo) is True
    assert fc.commit_on_history("f" * 40, repo) is False


def test_the_record_check_names_each_difference_of_a_present_folder(tmp_path: Path) -> None:
    files = _files()
    listed = _listed(files)
    first, second, third = sorted(files)
    folder = _folder(tmp_path / "f", {first: files[first], second: b"changed"})
    (folder / "stray.json").write_bytes(b"{}")
    assert fc.folder_differences(folder, listed) == [
        f"{second}: sha256 differs",
        f"{third}: missing",
        "stray.json: not in the record's list",
    ]


# The procedure's pre-upload check (docs/conventions/deposit.md, step 3).


def _packable(tmp_path: Path, extra: Mapping[str, bytes] | None = None) -> Path:
    repo = _repo(tmp_path)
    _folder(repo / TARGET, {**_files(), **(extra or {})})
    return repo


def _pack(repo: Path, env: Mapping[str, str] | None = None) -> tuple[Path, dict[str, Any]]:
    return fc.pack(
        config=repo / "research/configs/run-a.json",
        model=MODEL,
        commit="1" * 40,
        environment="sandbox",
        record_id="42",
        doi="10.5072/zenodo.42",
        license="the-licence-the-lead-names",
        repo=repo,
        env=env or {},
    )


def test_pack_writes_an_archive_and_a_record_that_fetch_reads_back(tmp_path: Path) -> None:
    repo = _packable(tmp_path)
    archive, record = _pack(repo)
    assert archive == repo / ".engram/deposits/run-a/run-a-cassettes.tar.gz"
    assert record["target"] == TARGET
    assert record["archive"]["sha256"] == _sha(archive.read_bytes())
    assert len(record["files"]) == 3
    written = repo / ".engram/deposits/run-a/run-a.json"
    assert json.loads(written.read_text(encoding="utf-8")) == record
    # A reader's clone: the record committed, the archive downloaded, the folder absent.
    clone = _repo(tmp_path / "clone")
    (clone / "research/configs/deposits").mkdir(parents=True)
    committed = clone / "research/configs/deposits/run-a.json"
    committed.write_text(written.read_text(encoding="utf-8"), encoding="utf-8")
    calls: list[str] = []
    fc.fetch(committed, repo=clone, env={}, opener=_opener(archive.read_bytes(), calls))
    assert fc.folder_differences(clone / TARGET, record["files"]) == []


def test_the_check_refuses_a_provider_key_from_the_environment_without_printing_it(
    tmp_path: Path,
) -> None:
    secret = "zz-live-provider-credential-0123456789"
    _, data = _cassette(9, reply=f"the header was {secret}")
    repo = _packable(tmp_path, {_cassette(9)[0]: data})
    with pytest.raises(fc.DepositRefused, match="OPENROUTER_API_KEY") as refused:
        _pack(repo, env={"OPENROUTER_API_KEY": secret})
    assert secret not in str(refused.value)
    assert not (repo / ".engram/deposits").exists()


@pytest.mark.parametrize(
    "key",
    [
        "sk-ant-api03-" + "A" * 40,
        "sk-or-v1-" + "0123456789abcdef" * 4,
        "sk-proj-" + "B" * 40,
        "sk-" + "c" * 48,
        "AIza" + "D" * 35,
        "gsk_" + "e" * 52,
        "xai-" + "F" * 80,
        "hf_" + "g" * 34,
        "nvapi-" + "H" * 64,
    ],
)
def test_the_check_refuses_a_provider_key_by_its_shape(tmp_path: Path, key: str) -> None:
    name, data = _cassette(9, reply=f"key {key} end")
    repo = _packable(tmp_path, {name: data})
    with pytest.raises(fc.DepositRefused, match="provider key") as refused:
        _pack(repo)
    assert key not in str(refused.value)


def _refuses(tmp_path: Path, reply: str, match: str, env: Mapping[str, str] | None = None) -> None:
    name, data = _cassette(9, reply=reply)
    repo = _packable(tmp_path, {name: data})
    with pytest.raises(fc.DepositRefused, match=match):
        _pack(repo, env=env)
    assert not (repo / ".engram/deposits").exists()


SECRET = "zz-live-provider-credential-0123456789-abcdef"


@pytest.mark.parametrize(
    "form",
    [
        base64.b64encode(SECRET.encode()).decode(),
        "prefix " + base64.b64encode(b"xy" + SECRET.encode() + b"z").decode(),
        base64.urlsafe_b64encode(b"q" + SECRET.encode()).decode(),
        urllib.parse.quote(SECRET, safe="") + "%2F",
        SECRET[:20] + "\n" + SECRET[20:],
        SECRET[:10] + " " + SECRET[10:],
    ],
)
def test_the_check_refuses_an_encoded_or_split_environment_key(tmp_path: Path, form: str) -> None:
    _refuses(tmp_path, f"seen: {form}", "OPENROUTER_API_KEY", env={"OPENROUTER_API_KEY": SECRET})


@pytest.mark.parametrize(
    "text",
    [
        "SK-OR-V1-" + "0123456789ABCDEF" * 4,
        "Authorization: Bearer abcdefghijklmnop0123",
        "bearer " + "Q" * 20 + "9" * 10,
        "Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0",
    ],
)
def test_the_check_refuses_an_upper_case_key_and_a_bearer_token(tmp_path: Path, text: str) -> None:
    _refuses(tmp_path, text, "provider key")


@pytest.mark.parametrize("field", ["x-goog-api-key", "OPENAI_API_KEY", "token", "password"])
def test_the_check_refuses_more_credential_fields(tmp_path: Path, field: str) -> None:
    name, data = _cassette(9)
    body = json.loads(data)
    body["request"]["options"] = {field: "x"}
    repo = _packable(tmp_path, {name: json.dumps(body).encode()})
    with pytest.raises(fc.DepositRefused, match="credential field"):
        _pack(repo)


@pytest.mark.parametrize(
    "text",
    ["~/.engram/spend/ledger.jsonl", "~/.engram/tui.json", "%USERPROFILE%\\.engram\\tui.json"],
)
def test_the_check_refuses_the_per_user_engram_folder(tmp_path: Path, text: str) -> None:
    _refuses(tmp_path, text, "dogfood")


def test_the_check_refuses_the_wsl_form_of_a_windows_home(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(Path, "home", classmethod(lambda cls: Path("C:/Users/member")))
    _refuses(tmp_path, "/mnt/c/Users/member/work/notes.txt", "home path")


def test_english_with_bearer_in_it_passes(tmp_path: Path) -> None:
    name, data = _cassette(9, reply="the standard-bearer responsibilities, bearer bonds")
    repo = _packable(tmp_path, {name: data})
    _, record = _pack(repo)
    assert len(record["files"]) == 4


def test_a_person_scope_that_only_starts_like_a_members_passes(tmp_path: Path) -> None:
    name, data = _cassette(9, reply="scope person:omari and person:shadya")
    repo = _packable(tmp_path, {name: data})
    _, record = _pack(repo)
    assert len(record["files"]) == 4


def test_the_check_refuses_a_credential_field(tmp_path: Path) -> None:
    name, data = _cassette(9)
    body = json.loads(data)
    body["request"]["headers"] = {"Authorization": "x"}
    repo = _packable(tmp_path, {name: json.dumps(body).encode()})
    with pytest.raises(fc.DepositRefused, match="credential field"):
        _pack(repo)


@pytest.mark.parametrize(
    "item",
    ["person:omar/memory", "longmemeval/q1", "", "dogfood/x"],
)
def test_the_check_refuses_a_cassette_whose_item_is_not_the_runs_benchmark(
    tmp_path: Path, item: str
) -> None:
    name, data = _cassette(9, item=item)
    repo = _packable(tmp_path, {name: data})
    with pytest.raises(fc.DepositRefused, match="not an item of benchmark gatemem"):
        _pack(repo)


@pytest.mark.parametrize(
    "marker",
    [
        "{home}/.claude/projects/x/memory/MEMORY.md",
        "C:\\Users\\member\\.claude\\projects\\x\\memory",
        "scope person:mohamad",
        "the log at ~/.engram/engram.db",
    ],
)
def test_the_check_refuses_dogfood_content(tmp_path: Path, marker: str) -> None:
    home = str(Path.home())
    text = marker.replace("{home}", home.replace("\\", "/"))
    name, data = _cassette(9, reply=text)
    repo = _packable(tmp_path, {name: data})
    with pytest.raises(fc.DepositRefused, match="dogfood"):
        _pack(repo)


def test_the_check_refuses_the_operators_home_path(tmp_path: Path) -> None:
    home = str(Path.home())
    name, data = _cassette(9, reply=json.dumps({"cwd": home})[1:-1])
    repo = _packable(tmp_path, {name: data})
    with pytest.raises(fc.DepositRefused, match="dogfood"):
        _pack(repo)


@pytest.mark.parametrize(
    "extra",
    [
        {"a" * 64 + ".json.1234.tmp": b"{}"},  # a write a crash interrupted (cached.ts)
        {"notes.txt": b"hello"},
        {"sub/" + "b" * 64 + ".json": b"{}"},
        {"c" * 64 + ".json": b"not json"},
        {"d" * 64 + ".json": json.dumps({"key": "e" * 64}).encode()},
    ],
)
def test_the_check_refuses_anything_that_is_not_a_cassette(
    tmp_path: Path, extra: dict[str, bytes]
) -> None:
    repo = _packable(tmp_path, extra)
    with pytest.raises(fc.DepositRefused, match="not a cassette"):
        _pack(repo)
    assert not (repo / ".engram/deposits").exists()


@pytest.mark.parametrize("benchmark", ["tau2", "merit"])
def test_a_proxy_recorded_benchmark_is_refused_by_rule(tmp_path: Path, benchmark: str) -> None:
    repo = _packable(tmp_path)
    config = {"name": "run-a", "benchmark": benchmark}
    (repo / "research/configs/run-a.json").write_text(json.dumps(config), encoding="utf-8")
    with pytest.raises(fc.DepositRefused, match="cassette proxy"):
        _pack(repo)


def test_pack_refuses_a_config_outside_the_repository(tmp_path: Path) -> None:
    repo = _packable(tmp_path)
    outside = tmp_path / "elsewhere.json"
    outside.write_text(json.dumps({"name": "run-a", "benchmark": "gatemem"}), encoding="utf-8")
    with pytest.raises(fc.DepositRefused, match="not inside the repository"):
        fc.pack(
            config=outside,
            model=MODEL,
            commit="1" * 40,
            environment="sandbox",
            record_id="42",
            doi="10.5072/zenodo.42",
            license="anything",
            repo=repo,
            env={},
        )


def test_a_suite_config_is_refused(tmp_path: Path) -> None:
    repo = _packable(tmp_path)
    suite = {"name": "run-a", "suite": ["run-b.json"], "benchmark": "gatemem"}
    (repo / "research/configs/run-a.json").write_text(json.dumps(suite), encoding="utf-8")
    with pytest.raises(fc.DepositRefused, match="is a suite"):
        _pack(repo)


def test_a_json_file_whose_key_is_its_short_name_is_not_a_cassette(tmp_path: Path) -> None:
    _, data = _cassette(9)
    body = json.loads(data)
    body["key"] = "abc"
    repo = _packable(tmp_path, {"abc.json": json.dumps(body).encode()})
    with pytest.raises(fc.DepositRefused, match="not a cassette"):
        _pack(repo)


@pytest.mark.parametrize(
    ("field", "value"),
    [("doi", "10.5281/zenodo.42"), ("commit", "pending"), ("record_id", "042")],
)
def test_pack_checks_the_record_before_writing_anything(
    tmp_path: Path, field: str, value: str
) -> None:
    repo = _packable(tmp_path)
    args: dict[str, Any] = {
        "config": repo / "research/configs/run-a.json",
        "model": MODEL,
        "commit": "1" * 40,
        "environment": "sandbox",
        "record_id": "42",
        "doi": "10.5072/zenodo.42",
        "license": "anything",
        "repo": repo,
        "env": {},
    }
    args[field] = value
    with pytest.raises(fc.DepositRefused, match="record field"):
        fc.pack(**args)
    assert not (repo / ".engram/deposits").exists()


def test_pack_refuses_an_archive_that_does_not_hold_the_list(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    repo = _packable(tmp_path)
    real = fc.build_archive

    def short(folder: Path, names: Any, out: Path) -> None:
        real(folder, sorted(names)[1:], out)

    monkeypatch.setattr(fc, "build_archive", short)
    with pytest.raises(fc.DepositRefused, match="missing from the archive"):
        _pack(repo)
    assert not (repo / ".engram/deposits/run-a/run-a.json").exists()


def test_the_check_refuses_a_missing_or_empty_folder(tmp_path: Path) -> None:
    repo = _repo(tmp_path)
    with pytest.raises(fc.DepositRefused, match="no cassettes"):
        _pack(repo)
    (repo / TARGET).mkdir(parents=True)
    with pytest.raises(fc.DepositRefused, match="no cassettes"):
        _pack(repo)


def _fixture_runs() -> list[tuple[str, Path, dict[str, Any]]]:
    """Every runner config whose committed scripted cassettes carry its benchmark's items."""
    out = []
    for path in sorted((REPO / "research/configs").glob("*.json")):
        config = json.loads(path.read_text(encoding="utf-8"))
        cassettes = config.get("cassettes")
        if not isinstance(cassettes, str) or "benchmark" not in config:
            continue
        folder = (path.parent / cassettes).resolve()
        if folder.is_relative_to(REPO / "fixtures/cassettes") and folder.is_dir():
            out.append((path.name, folder, config))
    return out


def test_the_check_passes_on_every_committed_fixture_runs_cassettes() -> None:
    runs = _fixture_runs()
    assert len(runs) >= 5
    for name, folder, config in runs:
        listed = fc.pre_upload_check(folder, config, env={})
        assert len(listed) == len(list(folder.iterdir())), name
