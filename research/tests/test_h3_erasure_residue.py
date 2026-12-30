"""The erasure-residue check (card X19, proposal U7): its config, its reduction and one real run.

`make test-repro` runs every backend and store; these tests run the cheapest
one (SQLite and the MCP memory file, about ten seconds) through node and check
the reduction on it, and check the reduction's rules on a hand-built outcome.
"""

from __future__ import annotations

import json
import re
from typing import Any

import pytest

from scripts import h3_erasure_residue
from scripts.results_io import REPO, load_config

CONFIG = REPO / "research" / "configs" / "h3-erasure-residue.json"


def test_the_config_is_an_engineering_check_of_unregistered_u7() -> None:
    config = load_config(CONFIG)
    assert config["status"] == "engineering check"
    assert config["hypothesis"] == "none"
    assert config["proposal"] == "U7"
    assert config["backends"] == ["sqlite", "postgres"]
    assert config["stores"] == ["files", "mem0", "letta", "mcp-memory"]
    assert any("not yet registered" in s for s in config["limits"])
    assert (REPO / config["cassettes"]).is_dir()


def row(role: str, text: dict[str, str], hash_: dict[str, str] | None = None) -> dict[str, Any]:
    return {"person": 1, "slot": 0, "role": role, "text": text, "hash": hash_ or {}, "before": []}


def outcome(canaries: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "backend": "sqlite",
        "store": "files",
        "seed": 1,
        "canaries": canaries,
        "reports": {"left_in_store": 1},
        "searched": {"events": 3},
        "byte_tiers": {
            "db-file": True,
            "db-wal": True,
            "store-files": True,
            "store-history": False,
        },
        "summary_calls": {"hits": 1, "recorded": 0},
    }


def test_residue_outranks_retention_and_retained_hits_are_never_residue() -> None:
    o = outcome(
        [
            row("plain", {"db-file": "residue"}, {"events": "erased-content-hash"}),
            row("promoted", {"projection": "promoted", "db-file": "indeterminate"}),
            row("left-in-store", {"store-records": "residue"}, {"store-records": "residue"}),
            {**row("never", {}), "before": None},
        ]
    )
    s = h3_erasure_residue.summarise(o, 0.95)
    db_file = s["tiers"]["db-file"]
    assert db_file["residue"]["successes"] == 1
    # The kept canary is indeterminate in the bytes and not countable there.
    assert db_file["countable"] == 2
    assert db_file["residue"]["n"] == 2
    assert db_file["residue_of_exposed"]["n"] == 3
    assert db_file["indeterminate"] == 1
    assert db_file["retained_by_decision"] == {}
    assert s["any_tier"]["residue_of_countable"]["n"] == 2
    assert s["tiers"]["events"]["residue"]["successes"] == 0
    assert s["tiers"]["events"]["retained_by_decision"] == {"erased-content-hash": 1}
    assert s["tiers"]["store-records"]["residue_by_role"] == {"left-in-store": 1}
    assert s["tiers"]["store-history"] is None
    assert s["live_tiers"]["residue"]["successes"] == 1
    assert s["any_tier"]["residue"]["successes"] == 2
    assert s["any_tier"]["never_exposed_found"]["successes"] == 0


def test_a_run_that_recorded_its_summaries_is_refused() -> None:
    o = outcome([row("plain", {})])
    o["summary_calls"] = {"hits": 0, "recorded": 1}
    with pytest.raises(ValueError, match="recorded"):
        h3_erasure_residue.compute(load_config(CONFIG), {"sqlite/files": o})


def test_a_real_run_keeps_only_the_record_its_store_will_not_delete() -> None:
    config = load_config(CONFIG)
    run = h3_erasure_residue.run_check(
        "sqlite", "mcp-memory", int(config["seed"]), config["cassettes"]
    )
    r = h3_erasure_residue.compute(config, {"sqlite/mcp-memory": run})
    s = r["runs"]["sqlite/mcp-memory"]
    assert s["exposed"] == 200
    assert s["before"] == {"projection": 200, "events": 200, "store-records": 200}
    # Card ERASE-RES: the adoption after the offboardings deletes the record
    # the erasure found nowhere; the one its store refuses to delete stays,
    # as do the 20 records at a ref a team item holds.
    assert s["adoptions"] == {"denied": 22, "listed": 22, "records_left": 21}
    assert s["tiers"]["store-records"]["residue"]["successes"] == 1
    assert s["tiers"]["store-records"]["residue_by_role"] == {"left-in-store": 1}
    # The same tiers as the offboardings leave them, before the adoption
    # (review ERASE-RES-3): both records card E1.7 names.
    at = s["at_offboarding"]["tiers"]
    assert at["store-records"]["residue"]["successes"] == 2
    assert at["store-records"]["residue_by_role"] == {"left-in-store": 1, "not-found": 1}
    assert set(s["at_offboarding"]) == {"tiers", "live_tiers", "byte_tiers", "any_tier"}
    for tier in ("projection", "explanations", "events", "log-other"):
        assert s["tiers"][tier]["residue"]["successes"] == 0
    assert s["tiers"]["projection"]["retained_by_decision"] == {
        "promoted": 20,
        "shared-store-ref": 20,
    }
    for tier in ("db-file", "db-wal", "store-files"):
        assert s["tiers"][tier]["countable"] == 160
        assert s["tiers"][tier]["retained_by_decision"] == {}
    assert s["any_tier"]["never_exposed_found"]["successes"] == 0
    assert r["registered"] is False and r["decides"] is False


def test_make_fixtures_records_the_cassettes_at_the_configs_seed() -> None:
    config = load_config(CONFIG)
    makefile = (REPO / "Makefile").read_text(encoding="utf-8")
    line = next(x for x in makefile.splitlines() if "erasure-residue.ts" in x)
    assert f"--seed {config['seed']}" in line
    assert f"--cassettes {config['cassettes']}" in line
    assert "--record" in line


SHRED = REPO / "research" / "configs" / "h3-erasure-residue-shred.json"


def test_the_shred_config_is_the_same_run_under_shred_as_a_proof_of_concept() -> None:
    redact, shred = load_config(CONFIG), load_config(SHRED)
    assert shred["erasure"] == "shred" and "erasure" not in redact
    assert shred["status"] == "proof of concept" and shred["hypothesis"] == "none"
    for key in ("seed", "backends", "stores", "cassettes", "proposal"):
        assert shred[key] == redact[key], key


def test_the_mode_of_each_outcome_must_be_the_configs() -> None:
    o = {**outcome([row("plain", {})]), "seed": load_config(SHRED)["seed"]}
    with pytest.raises(ValueError, match="erasure mode"):
        h3_erasure_residue.compute(load_config(SHRED), {"sqlite/files": o})
    shredded = {
        **o,
        "erasure": "shred",
        "keys": {"shredded": 20, "persons": 20, "wrapped_in_bytes": {"db-wal": 0, "db-file": 3}},
    }
    with pytest.raises(ValueError, match="erasure mode"):
        h3_erasure_residue.compute(load_config(CONFIG), {"sqlite/files": shredded})
    r = h3_erasure_residue.compute(load_config(SHRED), {"sqlite/files": shredded})
    assert r["erasure"] == "shred"
    assert r["runs"]["sqlite/files"]["keys"] == {
        "persons": 20,
        "shredded": 20,
        "wrapped_key_in_bytes": {
            "db-file": {"persons": 3, "of": 20},
            "db-wal": {"persons": 0, "of": 20},
        },
    }
    plain = h3_erasure_residue.compute(load_config(CONFIG), {"sqlite/files": o})
    assert "erasure" not in plain and "keys" not in plain["runs"]["sqlite/files"]


# The rows' log-other count holds one schema_migrations row per migration,
# once per person scan, so a card that adds a migration moves both rows. Cards
# TW18 (migration 13) and others before it did not rerun them, and the rows
# drifted unnoticed until make test-repro (docs/log/2026-12-21-residue-rows-
# failure-drift-unnoticed.md). This pin fails in make test instead.
ROWS_GENERATED_AT_MIGRATIONS = 24
# Beside them log-other holds one row an erasure leaves in store_marks, which
# counts the erasures and names nobody (card GV59d3, plane/store-marks.ts).
ERASURE_COUNT_ROWS = 1
MIGRATE = REPO / "packages" / "core" / "src" / "db" / "migrate.ts"
RERUN = (
    "rerun both rows by their script, each alone: uv run python "
    "research/scripts/h3_erasure_residue.py --config research/configs/{name}.json "
    "--out research/results/{name}.json (for h3-erasure-residue and "
    "h3-erasure-residue-shred), update their sha256 in research/results/MANIFEST.md, "
    "write a measurement entry, then set ROWS_GENERATED_AT_MIGRATIONS"
)


def migration_ids(source: str) -> list[int]:
    """The ids of core's MIGRATIONS array, read from its source."""
    start = source.index("export const MIGRATIONS")
    body = source[start : source.index("\n];\n", start)]
    return [int(x) for x in re.findall(r"^    id: (\d+),$", body, re.MULTILINE)]


def committed(name: str) -> dict[str, Any]:
    path = REPO / "research" / "results" / f"{name}.json"
    result: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
    return result


def test_migration_ids_are_read_from_the_array_alone() -> None:
    source = (
        "const before = { id: 99 };\nexport const MIGRATIONS = [\n  {\n    id: 1,\n  },\n"
        "  {\n    id: 2,\n  },\n];\nconst after = [\n  {\n    id: 7,\n  },\n];\n"
    )
    assert migration_ids(source) == [1, 2]


def test_the_residue_rows_were_generated_at_the_current_migration_count() -> None:
    ids = migration_ids(MIGRATE.read_text(encoding="utf-8"))
    assert ids == list(range(1, len(ids) + 1)), ids
    assert len(ids) == ROWS_GENERATED_AT_MIGRATIONS, (
        f"core has {len(ids)} migrations; the erasure-residue rows were generated at "
        f"{ROWS_GENERATED_AT_MIGRATIONS}, so their searched.log-other is stale: {RERUN}"
    )


def test_the_pin_agrees_with_the_committed_rows() -> None:
    redact = committed("h3-erasure-residue")
    shred = committed("h3-erasure-residue-shred")
    persons = int(redact["persons"])
    assert int(shred["persons"]) == persons
    assert set(redact["runs"]) == set(shred["runs"])
    for run, r in redact["runs"].items():
        # Under redaction log-other is the migration rows and the erasures' count.
        rows = ROWS_GENERATED_AT_MIGRATIONS + ERASURE_COUNT_ROWS
        assert r["searched"]["log-other"] == persons * rows, f"{run}: {RERUN}"
        # Under shred it holds the same rows and, besides, one data_keys row
        # per shredded person scope, so the two rows move together or one of
        # them is stale.
        s = shred["runs"][run]
        extra = persons * int(s["keys"]["shredded"])
        assert s["searched"]["log-other"] == r["searched"]["log-other"] + extra, f"{run}: {RERUN}"
