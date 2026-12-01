"""Tests for research/scripts/claims_ledger.py, the claims ledger (card PC4, ADR 0054)."""

from __future__ import annotations

import copy
import hashlib
import json
import re
from pathlib import Path
from typing import Any

import pytest

from scripts.claims_ledger import (
    LedgerError,
    banned_now,
    build,
    main,
    rank,
)
from scripts.results_register import HYPOTHESIS_RESULTS, STATUSES, load_manifest_rows

REPO = Path(__file__).resolve().parents[2]
CONFIG = REPO / "research" / "configs" / "claims.json"
LEDGER = REPO / "docs" / "research" / "claims.md"
ADR = REPO / "docs" / "decisions" / "0054-systems-thesis-with-pilot-proofs-of-concept.md"


def _real() -> dict[str, Any]:
    config: dict[str, Any] = json.loads(CONFIG.read_text(encoding="utf-8"))
    return config


# The committed ledger and the real config.


def test_committed_ledger_is_current() -> None:
    assert LEDGER.read_text(encoding="utf-8") == build(REPO, _real()), (
        "docs/research/claims.md is stale: run make claims-ledger"
    )


def test_the_tiers_are_adr_0054s_in_its_order_and_wording() -> None:
    config = _real()
    names = [t["name"] for t in config["tiers"]]
    assert names == [
        "proved or model-checked",
        "measured model-free",
        "shown on scripted models",
        "shown at pilot size",
        "not shown",
    ]
    adr = ADR.read_text(encoding="utf-8")
    for tier in config["tiers"][:-1]:
        assert f"{tier['name']} ({tier['means']})" in adr, tier["name"]
    assert "not shown. Card PC4" in adr
    assert rank("proved or model-checked") > rank("shown at pilot size") > rank("not shown")


def test_every_register_status_has_a_ceiling_and_a_pilot_row_backs_nothing_above_pilot() -> None:
    ceilings = _real()["ceilings"]
    assert set(ceilings) == set(STATUSES)
    assert ceilings["pilot"] == "shown at pilot size"
    for status, tier in ceilings.items():
        if status not in ("proof of concept", "pilot"):
            assert rank(tier) <= rank("measured model-free"), status


def test_every_manifest_row_backs_a_claim_and_hashes() -> None:
    config = _real()
    rows = load_manifest_rows(REPO)
    cited = {
        e["paths"][0]
        for key, e in config["evidence"].items()
        if e["kind"] == "row" and any(key in c["evidence"] for c in config["claims"])
    }
    assert cited == set(rows)
    for file, row in rows.items():
        assert hashlib.sha256((REPO / file).read_bytes()).hexdigest() == row.sha256


def test_h1_to_h5_behaviour_is_not_shown_until_a_pilot_row_lands() -> None:
    config = _real()
    behaviour = [c for c in config["claims"] if c["behaviour"]]
    assert {c["hypothesis"] for c in behaviour} >= {"H1", "H2", "H3", "H4", "H5"}
    rows = load_manifest_rows(REPO)
    register = json.loads(
        (REPO / "research/configs/results-register.json").read_text(encoding="utf-8")
    )
    # No pilot row is committed yet (card PC5 commits the first), so no behaviour is shown.
    assert not [r for r in register["results"] if r["status"] == "pilot" and r["file"] in rows]
    for c in behaviour:
        assert c["tier"] == "not shown", c["id"]


def test_the_proofs_name_what_they_are_proofs_of() -> None:
    """Strict: the Cedar proofs are of the export, modulo grants; the Quint check of the model."""
    config = _real()
    proved = {k: e for k, e in config["evidence"].items() if e["tier"] == "proved or model-checked"}
    assert proved
    cedar = [e for e in proved.values() if "cedar" in e["paths"][0]]
    quint = [e for e in proved.values() if e["paths"][0] == "specs/commit.qnt"]
    assert len(cedar) == 1 and len(quint) == 1
    assert "Cedar export" in cedar[0]["of"] and "modulo grants" in cedar[0]["of"]
    assert "not of" in cedar[0]["of"]
    assert "model" in quint[0]["of"] and "not of the code" in quint[0]["of"]
    assert "depth 4" in quint[0]["bound"]
    # The invariants and the Quint trace replay are measured, not proved.
    for e in config["evidence"].values():
        joined = " ".join(e["paths"])
        if "invariants.test.ts" in joined or "quint-trace-replay" in joined:
            assert e["tier"] == "measured model-free"


def test_no_phrasing_is_refused_in_the_ledgers_own_wording() -> None:
    config = _real()
    refused = banned_now(config)
    assert refused, "the confirmatory phrasings are refused whatever the tiers"
    for c in config["claims"]:
        for text in (c["claim"], c["wording"]):
            for p in refused:
                assert not re.search(p["pattern"], text, re.IGNORECASE), (c["id"], p["id"])


def test_the_confirmatory_phrasings_are_refused_whatever_the_tiers() -> None:
    config = _real()
    for c in config["claims"]:
        c["tier"] = "proved or model-checked"
    refused = {p["id"] for p in banned_now(config)}
    confirmatory = {p["id"] for p in config["phrasings"] if p["implies"] == "confirmatory test"}
    assert confirmatory and confirmatory == refused
    assert not HYPOTHESIS_RESULTS, "no status is a hypothesis result; a pilot decides nothing"


# Synthetic repositories: each rule refuses what it should.

PATTERN = r"\bstore independence (is|was) (a )?(proved|proven)\b"


def _repo(tmp_path: Path, *, sha: str | None = None, status: str = "reach measurement") -> Path:
    root = tmp_path / "repo"
    for d in ("research/results", "research/configs", "docs/research", "specs", "tests"):
        (root / d).mkdir(parents=True, exist_ok=True)
    result = root / "research/results/h1-x.json"
    result.write_bytes(b'{"n": 1}\n')
    digest = sha or hashlib.sha256(result.read_bytes()).hexdigest()
    (root / "research/results/MANIFEST.md").write_text(
        "| file | config | script | commit | sha256 | figure |\n|---|---|---|---|---|---|\n"
        f"| research/results/h1-x.json | research/configs/x.json | research/scripts/x.py | abc | "
        f"{digest} | none |\n",
        encoding="utf-8",
        newline="\n",
    )
    (root / "research/configs/results-register.json").write_text(
        json.dumps({"results": [{"file": "research/results/h1-x.json", "status": status}]}),
        encoding="utf-8",
    )
    (root / "README.md").write_text("# R\n", encoding="utf-8", newline="\n")
    (root / "specs/m.qnt").write_text("module m {}\n", encoding="utf-8", newline="\n")
    (root / "tests/t.test.ts").write_text("// t\n", encoding="utf-8", newline="\n")
    return root


def _config(**claim: Any) -> dict[str, Any]:
    real = _real()
    base: dict[str, Any] = {
        "id": "reach",
        "claim": "The plane admits what it should.",
        "tier": "measured model-free",
        "behaviour": False,
        "hypothesis": "none",
        "evidence": ["row-x"],
        "sources": ["README.md"],
        "wording": "Measured with no model on the fixture.",
        "limits": "None.",
    }
    base.update(claim)
    return {
        "title": "Claims ledger",
        "intro": ["Intro."],
        "tiers": real["tiers"],
        "confirmatory": real["confirmatory"],
        "ceilings": real["ceilings"],
        "scan": ["README.md"],
        "evidence": {
            "row-x": {
                "kind": "row",
                "paths": ["research/results/h1-x.json"],
                "tier": "measured model-free",
            },
            "spec": {
                "kind": "spec",
                "paths": ["specs/m.qnt"],
                "tier": "proved or model-checked",
                "of": "the model m, not of the code",
                "bound": "every interleaving to depth 4",
            },
            "test": {"kind": "test", "paths": ["tests/t.test.ts"], "tier": "measured model-free"},
            "scripted": {
                "kind": "test",
                "paths": ["tests/t.test.ts"],
                "tier": "shown on scripted models",
            },
        },
        "claims": [base],
        "phrasings": [
            {
                "id": "P1",
                "pattern": PATTERN,
                "implies": "proved or model-checked",
                "about": ["reach"],
                "why": "w",
            },
            {
                "id": "P2",
                "pattern": r"\bconfirms H[1-5]\b",
                "implies": "confirmatory test",
                "about": [],
                "why": "w",
            },
        ],
        "exemptions": [],
    }


def test_build_renders_a_claim_with_its_tier_wording_and_evidence(tmp_path: Path) -> None:
    text = build(_repo(tmp_path), _config())
    assert "### `reach`: The plane admits what it should." in text
    assert "- **Tier.** measured model-free" in text
    assert "- **Say it as.** Measured with no model on the fixture." in text
    assert "`research/results/h1-x.json` (MANIFEST row, status reach measurement" in text
    assert "| measured model-free | 1 |" in text


@pytest.mark.parametrize(
    ("claim", "message"),
    [
        ({"evidence": []}, "no evidence"),
        ({"tier": "proved or model-checked"}, "stronger than its weakest evidence"),
        ({"tier": "shown on scripted models"}, "weaker than its weakest evidence"),
        ({"tier": "certain"}, "not a tier"),
        ({"evidence": ["nowhere"]}, "names no evidence"),
        ({"sources": ["docs/none.md"]}, "does not exist"),
        ({"behaviour": True, "hypothesis": "H1"}, "a model's behaviour"),
        ({"wording": "The store independence is proven here."}, "refused phrasing P1"),
        ({"evidence": ["test", "scripted"], "tier": "measured model-free"}, "stronger than"),
    ],
)
def test_build_refuses_a_claim(tmp_path: Path, claim: dict[str, Any], message: str) -> None:
    with pytest.raises(LedgerError, match=message):
        build(_repo(tmp_path), _config(**claim))


def test_a_not_shown_claim_needs_no_evidence_and_may_cite_what_is_shown_without_a_model(
    tmp_path: Path,
) -> None:
    root = _repo(tmp_path)
    config = _config(tier="not shown", evidence=[], behaviour=True, hypothesis="H1")
    config["claims"].append(dict(_config()["claims"][0], id="backs-the-row"))
    text = build(root, config)
    assert "- **Evidence.** none" in text
    text = build(root, _config(tier="not shown", behaviour=True, hypothesis="H1"))
    assert "- **Shown without a model.**" in text


def test_a_pilot_row_cannot_back_a_proved_claim(tmp_path: Path) -> None:
    config = _config(tier="proved or model-checked")
    config["evidence"]["row-x"]["tier"] = "proved or model-checked"
    config["evidence"]["row-x"]["of"] = "o"
    config["evidence"]["row-x"]["domain"] = "d"
    with pytest.raises(LedgerError, match="status pilot backs at most shown at pilot size"):
        build(_repo(tmp_path, status="pilot"), config)
    # The same row under a status whose ceiling allows a proof is accepted.
    build(_repo(tmp_path / "poc", status="proof of concept"), config)


def test_a_pilot_row_backs_a_pilot_claim(tmp_path: Path) -> None:
    config = _config(tier="shown at pilot size", behaviour=True, hypothesis="H1")
    config["evidence"]["row-x"]["tier"] = "shown at pilot size"
    text = build(_repo(tmp_path, status="pilot"), config)
    assert "status pilot" in text
    # A behavioural claim at pilot size must rest on a pilot row, not on a test.
    config = _config(tier="shown at pilot size", behaviour=True, hypothesis="H1", evidence=["test"])
    config["evidence"]["test"]["tier"] = "shown at pilot size"
    with pytest.raises(LedgerError, match="needs a MANIFEST row whose status is pilot"):
        build(_repo(tmp_path / "t"), config)


@pytest.mark.parametrize(
    ("change", "message"),
    [
        (lambda c: c["evidence"]["spec"].pop("of"), "names no `of`"),
        (lambda c: c["evidence"]["spec"].pop("bound"), "names no domain or bound"),
        (lambda c: c["evidence"]["row-x"].update(paths=["research/results/h1-y.json"]), "exist"),
        (lambda c: c["evidence"]["test"].update(paths=["tests/none.ts"]), "does not exist"),
        (lambda c: c["evidence"]["test"].update(kind="vibe"), "kind"),
        (lambda c: c["phrasings"][0].update(about=["ghost"]), "names no claim"),
        (lambda c: c["phrasings"][0].update(implies="sure"), "implies"),
        (lambda c: c["phrasings"][0].update(pattern="("), "does not compile"),
        (lambda c: c["exemptions"].append({"file": "x.md"}), "exemption"),
        (lambda c: c.update(scan=["nowhere.md"]), "scan"),
    ],
)
def test_build_refuses_a_config(tmp_path: Path, change: Any, message: str) -> None:
    config = _config()
    config["claims"].append(
        dict(
            config["claims"][0], id="spec-claim", evidence=["spec"], tier="proved or model-checked"
        )
    )
    change(config)
    with pytest.raises(LedgerError, match=message):
        build(_repo(tmp_path), config)


def test_a_row_must_hash_to_its_manifest_sha256(tmp_path: Path) -> None:
    with pytest.raises(LedgerError, match="sha256 does not match"):
        build(_repo(tmp_path, sha="0" * 64), _config())


def test_a_row_outside_the_manifest_is_refused(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    (root / "research/results/h1-z.json").write_text("{}\n", encoding="utf-8")
    config = _config()
    config["evidence"]["row-x"]["paths"] = ["research/results/h1-z.json"]
    with pytest.raises(LedgerError, match="not a MANIFEST row"):
        build(root, config)


def test_a_phrasing_is_refused_only_while_its_claim_is_below_what_it_implies(
    tmp_path: Path,
) -> None:
    config = _config()
    assert {p["id"] for p in banned_now(config)} == {"P1", "P2"}
    config["claims"][0]["tier"] = "proved or model-checked"
    assert {p["id"] for p in banned_now(config)} == {"P2"}


def test_the_ledger_is_byte_stable_and_check_fails_when_stale(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    config = _config()
    assert build(root, copy.deepcopy(config)) == build(root, copy.deepcopy(config))
    path = tmp_path / "claims.json"
    path.write_text(json.dumps(config), encoding="utf-8")
    out = root / "docs/research/claims.md"
    args = ["--root", str(root), "--config", str(path), "--out", str(out)]
    assert main([*args, "--check"]) == 1
    assert main(args) == 0
    assert main([*args, "--check"]) == 0
    raw = out.read_bytes()
    assert b"\r\n" not in raw
    assert str(tmp_path).encode() not in raw
    config["claims"][0]["wording"] = "Measured with no model on another fixture."
    path.write_text(json.dumps(config), encoding="utf-8")
    assert main([*args, "--check"]) == 1
