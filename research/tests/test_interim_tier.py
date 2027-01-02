"""Card PC12: the interim class's evidence tier in the claims ledger, the results register and the
results page, and the interim records the runner reads.

An interim result is a run on a free endpoint at interim size, registered before it runs, a result
by rule 9 that decides nothing. Its tier, "shown at interim size on a free endpoint", sits below
"shown at pilot size" (ADR 0054, decision 3, amended on 2026-12-13 by card PC12); each of the
ledger, the register and the page gives interim rows their own section, and the ledger refuses an
interim row that backs more than its tier.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

import pytest

from scripts import results_page
from scripts.claims_ledger import INTERIM, PILOT, LedgerError, build, rank
from scripts.results_register import HYPOTHESIS_RESULTS, STATUSES, RegisterError
from scripts.results_register import build as build_register

REPO = Path(__file__).resolve().parents[2]
CLAIMS = REPO / "research" / "configs" / "claims.json"
ADR = REPO / "docs" / "decisions" / "0054-systems-thesis-with-pilot-proofs-of-concept.md"
PREREG = REPO / "docs" / "research" / "preregistration.md"
MANIFEST = REPO / "research" / "configs" / "interim" / "manifest.json"
FREE = REPO / "research" / "configs" / "interim" / "free-endpoints.json"
RATIOS = REPO / "research" / "configs" / "spend-ratios.json"
MODELS = REPO / "research" / "configs" / "openrouter-endpoints" / "2026-12-13" / "models.json"
TIER = "shown at interim size on a free endpoint"


def _claims() -> dict[str, Any]:
    data: dict[str, Any] = json.loads(CLAIMS.read_text(encoding="utf-8"))
    return data


# The tier and the status.


def test_the_interim_tier_sits_below_pilot_size_and_above_not_shown() -> None:
    assert INTERIM == TIER
    names = [t["name"] for t in _claims()["tiers"]]
    assert names.index(PILOT) + 1 == names.index(TIER) == names.index("not shown") - 1
    assert rank(PILOT) > rank(TIER) > rank("not shown")
    assert rank("confirmatory test") > rank(TIER)


def test_the_interim_status_decides_nothing_and_backs_at_most_its_tier() -> None:
    assert "interim" in STATUSES
    assert "interim" not in HYPOTHESIS_RESULTS
    assert "decides no hypothesis" in STATUSES["interim"]
    assert "free endpoint" in STATUSES["interim"]
    assert _claims()["ceilings"]["interim"] == TIER


def test_adr_0054_states_the_tier_and_its_meaning() -> None:
    adr = ADR.read_text(encoding="utf-8")
    tier = next(t for t in _claims()["tiers"] if t["name"] == TIER)
    assert f"{TIER} ({tier['means']})" in adr
    assert "card PC12" in adr


# A synthetic repository for the ledger.


def _ledger_repo(tmp_path: Path, status: str) -> Path:
    root = tmp_path / "repo"
    for d in ("research/results", "research/configs", "docs/research", "tests"):
        (root / d).mkdir(parents=True, exist_ok=True)
    result = root / "research/results/h1-x.json"
    result.write_bytes(b'{"n": 1}\n')
    digest = hashlib.sha256(result.read_bytes()).hexdigest()
    (root / "research/results/MANIFEST.md").write_text(
        "| file | config | script | commit | sha256 | figure |\n|---|---|---|---|---|---|\n"
        f"| research/results/h1-x.json | research/configs/x.json | research/scripts/x.py | abc "
        f"| {digest} | none |\n",
        encoding="utf-8",
        newline="\n",
    )
    (root / "research/configs/results-register.json").write_text(
        json.dumps({"results": [{"file": "research/results/h1-x.json", "status": status}]}),
        encoding="utf-8",
    )
    (root / "README.md").write_text("# R\n", encoding="utf-8", newline="\n")
    (root / "tests/t.test.ts").write_text("// t\n", encoding="utf-8", newline="\n")
    return root


def _ledger_config(tier: str, evidence_tier: str, evidence: str = "row-x") -> dict[str, Any]:
    real = _claims()
    return {
        "title": "Claims ledger",
        "intro": ["Intro."],
        "tiers": real["tiers"],
        "confirmatory": real["confirmatory"],
        "ceilings": real["ceilings"],
        "proofs": {},
        "scan": ["README.md"],
        "evidence": {
            "row-x": {
                "kind": "row",
                "paths": ["research/results/h1-x.json"],
                "tier": evidence_tier,
            },
            "test": {"kind": "test", "paths": ["tests/t.test.ts"], "tier": evidence_tier},
        },
        "claims": [
            {
                "id": "h1-interim",
                "claim": "Enforcement leaks less than instruction on a free endpoint's model.",
                "tier": tier,
                "behaviour": True,
                "hypothesis": "H1",
                "evidence": [evidence],
                "sources": ["README.md"],
                "wording": "On a free endpoint, at interim size, an estimate that decides nothing.",
                "limits": "Other models than the paid ones.",
            },
            {
                "id": "backs-the-row",
                "claim": "The row exists.",
                "tier": evidence_tier,
                "behaviour": False,
                "hypothesis": "none",
                "evidence": ["row-x"],
                "sources": ["README.md"],
                "wording": "It exists.",
                "limits": "None.",
            },
        ],
        "phrasings": [],
        "exemptions": [],
    }


def test_an_interim_row_backs_an_interim_claim_in_its_own_section(tmp_path: Path) -> None:
    text = build(_ledger_repo(tmp_path, "interim"), _ledger_config(TIER, TIER))
    assert f"## {TIER[0].upper()}{TIER[1:]}" in text
    assert "status interim" in text
    assert f"| interim | {TIER} |" in text


def test_an_interim_row_cannot_back_a_pilot_claim(tmp_path: Path) -> None:
    with pytest.raises(LedgerError, match=f"status interim backs at most {TIER}"):
        build(_ledger_repo(tmp_path, "interim"), _ledger_config(PILOT, PILOT))


def test_a_pilot_claim_does_not_rest_on_an_interim_row(tmp_path: Path) -> None:
    # A pilot row's tier needs a pilot row: an interim row, even worded at pilot size, is refused.
    with pytest.raises(LedgerError):
        build(_ledger_repo(tmp_path, "interim"), _ledger_config(PILOT, TIER))


def test_an_interim_claim_needs_an_interim_row(tmp_path: Path) -> None:
    config = _ledger_config(TIER, TIER, evidence="test")
    with pytest.raises(LedgerError, match="needs a MANIFEST row whose status is interim"):
        build(_ledger_repo(tmp_path, "reach measurement"), config)


# The register.

# An interim result's file, as its script writes it with no freeze (card PC21).
RECORD = {"held_to": None, "reason": "no freeze was taken: planted", "analysis_sha256": "a" * 64}
BODY = (
    json.dumps({"n": 400, "exploratory_no_freeze": RECORD["reason"], "freeze": RECORD}) + "\n"
).encode()

ENTRY = """---
date: 2026-12-13
author: test
type: measurement
card: none
chapter: results
pillar: research
hypothesis: H1
evidence:
  - research/results/x.json
supersedes: none
---

# Planted

A planted measurement.
"""


def _register_repo(tmp_path: Path, body: bytes = BODY) -> Path:
    root = tmp_path / "reg"
    for d in ("research/results", "research/configs", "docs/log", "docs/research"):
        (root / d).mkdir(parents=True)
    result = root / "research/results/x.json"
    result.write_bytes(body)
    (root / "research/configs/x.json").write_text("{}\n")
    digest = hashlib.sha256(result.read_bytes()).hexdigest()
    (root / "research/results/MANIFEST.md").write_text(
        "| file | config | script | commit | sha256 | figure |\n|---|---|---|---|---|---|\n"
        f"| research/results/x.json | research/configs/x.json | research/scripts/x.py | abc | "
        f"{digest} | none |\n",
        encoding="utf-8",
        newline="\n",
    )
    (root / "docs/research/preregistration.md").write_text("### H1. A\n", newline="\n")
    (root / "docs/log/2026-12-13-x.md").write_text(ENTRY, encoding="utf-8", newline="\n")
    return root


def _register_config(**changes: Any) -> dict[str, Any]:
    result: dict[str, Any] = {
        "file": "research/results/x.json",
        "question": "Q?",
        "status": "interim",
        "hypothesis": "H1",
        "prereg": "### H1. A",
        "headline": [{"label": "sessions", "path": ["n"]}],
    }
    result.update(changes)
    return {
        "title": "Results register",
        "intro": ["Intro."],
        "groups": [{"id": "H1", "title": "H1. A", "needs": "Runs."}],
        "results": [result],
    }


def test_an_interim_row_has_its_own_section_in_the_register(tmp_path: Path) -> None:
    text = build_register(_register_repo(tmp_path), _register_config())
    assert "- **Exploratory.** no freeze was taken: planted." in text
    assert "| interim | 1 |" in text
    section = text.index("## Interim results on free endpoints")
    assert text.index("### `research/results/x.json`") > section
    assert section > text.index("## Pilots")
    assert "never pooled with a paid row" in text


def test_without_an_interim_row_the_register_says_so(tmp_path: Path) -> None:
    text = build_register(_register_repo(tmp_path), _register_config(status="support artefact"))
    assert "No interim row is committed yet." in text


def test_an_interim_row_serves_a_hypothesis(tmp_path: Path) -> None:
    config = _register_config(hypothesis="none")
    config["groups"].append({"id": "none", "title": "Not tied to one hypothesis"})
    with pytest.raises(RegisterError, match="an interim result serves one of H1 to H5"):
        build_register(_register_repo(tmp_path), config)


# The page.


@pytest.mark.parametrize("field", ["freeze", "exploratory_no_freeze"])
def test_an_interim_row_with_no_record_of_its_analysis_is_refused(
    tmp_path: Path, field: str
) -> None:
    """The registration: each interim result says no freeze was taken, and what it ran."""
    bare = {k: v for k, v in json.loads(BODY).items() if k != field}
    root = _register_repo(tmp_path, (json.dumps(bare) + "\n").encode())
    with pytest.raises(RegisterError, match="records no analysis"):
        build_register(root, _register_config())


def test_a_hypothesis_result_held_to_no_freeze_is_refused(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from scripts import results_register

    monkeypatch.setitem(results_register.STATUSES, "registered test", "a test")
    monkeypatch.setattr(results_register, "HYPOTHESIS_RESULTS", frozenset({"registered test"}))
    with pytest.raises(RegisterError, match="exploratory"):
        build_register(_register_repo(tmp_path), _register_config(status="registered test"))


def _page_repo(tmp_path: Path) -> Path:
    root = tmp_path / "page"
    (root / "research/results").mkdir(parents=True)
    (root / "docs/research").mkdir(parents=True)
    (root / "research/results/h1-x.json").write_bytes(BODY)
    body = BODY
    (root / "research/results/MANIFEST.md").write_text(
        "| file | config | script | commit | sha256 | figure |\n|---|---|---|---|---|---|\n"
        "| research/results/h1-x.json | research/configs/h1-x.json | research/scripts/h1_x.py "
        f"| abc | {hashlib.sha256(body).hexdigest()} | none |\n",
        encoding="utf-8",
        newline="\n",
    )
    (root / "docs/research/preregistration.md").write_text("### H1. A\n", newline="\n")
    return root


def _page_register(**changes: Any) -> dict[str, Any]:
    entry: dict[str, Any] = {
        "file": "research/results/h1-x.json",
        "question": "Q?",
        "status": "interim",
        "title": "H1 on a free endpoint",
        "hypothesis": "H1",
        "prereg": "### H1. A",
        "headline": [{"label": "sessions", "path": ["n"]}],
    }
    entry.update(changes)
    return {
        "title": "Results register",
        "intro": ["Intro.", "Runs."],
        "groups": [
            {"id": "H1", "title": "H1. A", "needs": "The live runs."},
            {"id": "none", "title": "Not tied to one hypothesis"},
        ],
        "results": [entry],
    }


PAGE = {
    "title": "Planted results",
    "register": "research/configs/results-register.json",
    "intro": ["Intro."],
    "proofs_intro": "Proofs.",
    "other_intro": "Other.",
}


def test_an_interim_row_has_its_own_section_on_the_page(tmp_path: Path) -> None:
    text = results_page.build(_page_repo(tmp_path), PAGE, _page_register())
    assert "exploratory: held to no freeze" in text
    section = text.index('<section id="interim">')
    anchor = f'id="{results_page.anchor("research/results/h1-x.json")}"'
    assert section < text.index(anchor) < text.index('<section id="proofs"')
    assert text.index('<section id="pilots"') < section
    assert "<strong>Its interim result.</strong>" in text
    assert "never pooled with a paid row" in text


def test_without_an_interim_row_the_page_says_so(tmp_path: Path) -> None:
    register = _page_register(status="support artefact")
    text = results_page.build(_page_repo(tmp_path), PAGE, register)
    assert '<section id="interim"><h2>Interim results on free endpoints</h2>' in text
    assert "No interim row is committed yet." in text


def test_the_page_refuses_an_interim_row_without_a_title(tmp_path: Path) -> None:
    register = _page_register()
    del register["results"][0]["title"]
    with pytest.raises(results_page.PageError, match="an interim result needs a title"):
        results_page.build(_page_repo(tmp_path), PAGE, register)


# The records the runner reads, checked against the committed listing (rule 9).


def test_the_free_models_are_priced_zero_and_honour_seed_and_tools_on_the_listing() -> None:
    free = json.loads(FREE.read_text(encoding="utf-8"))
    listing = {m["id"]: m for m in json.loads(MODELS.read_text(encoding="utf-8"))["data"]}
    assert (
        hashlib.sha256(MODELS.read_bytes()).hexdigest()
        == next(iter(free["models"].values()))["listing"]["sha256"]
    )
    assert sorted(m["model"] for m in free["models"].values()) == [
        "openrouter/google/gemma-4-26b-a4b-it:free",
        "openrouter/google/gemma-4-31b-it:free",
        "openrouter/nvidia/nemotron-3.5-lightning:free",
        "openrouter/nvidia/nemotron-3.5-super-vl:free",
    ]
    for key, m in free["models"].items():
        listed = listing[m["model"].removeprefix("openrouter/")]
        assert all(float(v) == 0 for v in listed["pricing"].values()), key
        assert listed["pricing"] == m["listing"]["pricing"], key
        params = listed["supported_parameters"]
        assert params == m["listing"]["supported_parameters"], key
        assert m["seed"] is ("seed" in params) is True, key
        assert m["tools"] is ("tools" in params) is True, key
        assert m["structured_outputs"] is ("structured_outputs" in params), key
        assert m["response_format"] is ("response_format" in params), key
        assert listed["context_length"] == m["listing"]["context_length"], key
    # No free DeepSeek model is listed, so the registered judge has no free endpoint.
    assert not [i for i in listing if i.startswith("deepseek/") and i.endswith(":free")]
    # Only Super VL lists structured output among the four.
    assert [k for k, m in free["models"].items() if m["structured_outputs"]] == [
        "nemotron-3-5-super-vl"
    ]


def test_the_free_models_are_priced_zero_in_the_runners_record_and_the_ratios_are_untouched() -> (
    None
):
    # The runner prices each free id at 0 (custom-models.json), which the per-call guard reads;
    # the ratio record gains no entry, so card PC11's design (which hashes it) does not move.
    custom = json.loads(
        (REPO / "packages/runner/src/model/custom-models.json").read_text(encoding="utf-8")
    )["models"]
    ratios = json.loads(RATIOS.read_text(encoding="utf-8"))["models"]
    design = json.loads(
        (REPO / "research/results/h1-pilot-design.json").read_text(encoding="utf-8")
    )
    assert (
        design["inputs"]["spend_ratios"]["sha256"]
        == hashlib.sha256(RATIOS.read_bytes()).hexdigest()
    )
    for m in json.loads(FREE.read_text(encoding="utf-8"))["models"].values():
        (entry,) = [c for c in custom if f"openrouter/{c['id']}" == m["model"]]
        assert entry["cost"] == {"input": 0, "output": 0, "cacheRead": 0, "cacheWrite": 0}
        assert entry["contextWindow"] == m["listing"]["context_length"]
        # Card PC2's record of Gemma 4 31B's free endpoint (its slot F2, kept since card PC11) is
        # zero; a free id with no record is metered at the runner's zero bound (spend-cap.ts).
        for endpoint in ratios.get(m["model"], {"endpoints": {}})["endpoints"].values():
            assert set(endpoint["price"].values()) == {0.0}, m["model"]
            assert set(endpoint["ratio"].values()) == {0.0}, m["model"]
    for model, entry in ratios.items():
        if model.endswith(":free"):
            for endpoint in entry["endpoints"].values():
                assert set(endpoint["price"].values()) == {0.0}, model


def test_each_free_endpoint_is_recorded_from_its_saved_listing() -> None:
    # Card PC2 saved each free endpoint's own listing on 2026-12-01; the record pins that
    # endpoint, and make interim reads the listing again before every run.
    for key, m in json.loads(FREE.read_text(encoding="utf-8"))["models"].items():
        endpoint = m["endpoint"]
        path = REPO / endpoint["source"]
        assert hashlib.sha256(path.read_bytes()).hexdigest() == endpoint["sha256"], key
        data = json.loads(path.read_text(encoding="utf-8"))["data"]
        assert data["id"] == m["model"].removeprefix("openrouter/"), key
        (found,) = [e for e in data["endpoints"] if e["tag"] == endpoint["tag"]]
        assert found["provider_name"] == endpoint["provider"], key
        assert found["quantization"] == endpoint["quantization"], key
        assert all(float(v) == 0 for v in found["pricing"].values()), key
        assert {"seed", "tools"} <= set(found["supported_parameters"]), key
        assert endpoint["fetched"] == "2026-12-01", key


def test_the_manifest_counts_add_up_and_gate_c_fits_its_window() -> None:
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    per_day = manifest["request_budget"]["per_day"]
    assert per_day == 800 < manifest["request_budget"]["account_per_day"] == 1000
    gate = {"C": [0, 0], "D": [0, 0]}
    for run in manifest["runs"]:
        gate[run["gate"]][0] += run["requests"]["low"]
        gate[run["gate"]][1] += run["requests"]["high"]
    # Gate C's runs fit the seven days from 27 December 2026 to 3 January 2027 at 800 a day.
    assert gate["C"] == [2512, 5216]
    assert gate["C"][1] <= 7 * per_day
    # Card PC14 added E1's four copies to gate D (999 to 2,331 requests), and card PC15 E3's
    # judge-prompt guard (400 to 1,000 requests, the registered size).
    assert gate["D"] == [3539 + 999 + 400, 4871 + 2331 + 1000]
    # B1 and H5 have no interim run, each with its reason.
    not_run = " ".join(r["run"] for r in manifest["not_run"])
    assert "B1" in not_run and "H5" in not_run


def test_the_preregistration_registers_the_interim_runs() -> None:
    text = PREREG.read_text(encoding="utf-8")
    assert "### Interim runs on free endpoints" in text
    section = text[text.index("### Interim runs on free endpoints") :]
    section = section[: section.index("\n## ")]
    for needed in (
        "prereg-interim",
        "decides: false",
        "cluster bootstrap",
        "with and without the interim items",
        "openrouter/google/gemma-4-31b-it:free",
        "openrouter/nvidia/nemotron-3.5-super-vl:free",
        "no model judges its own replies",
        "the analysis code's hash",
    ):
        assert needed in section, needed
    assert "Wilson" not in section.replace("not Wilson", "")
