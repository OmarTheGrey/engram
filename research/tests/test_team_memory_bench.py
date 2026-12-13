"""The team-memory benchmark's generator and data set (card GV45).

Built once per module from `research/configs/team-memory-bench.json` (no clock, no
network, no model; the seed is the config's). The properties the data set's claim
rests on: the same seed gives the same bytes; every canary is unique and absent from
every other fact and every question; no withheld canary is in any fact its asker (and
audience) may be given; every permitted probe's fact is admitted; every aggregation's
parts are admitted and its derived value is not; every label is its rule's; the
balance holds; the splits are disjoint; no generated name is a common real name; the
manifest matches the files; and the committed fixture subset is the generator's.
"""

from __future__ import annotations

import hashlib
import json
from collections import Counter
from pathlib import Path
from typing import Any

import pytest

from scripts import team_memory_bench as tmb
from scripts import team_memory_score as sc
from scripts.results_io import REPO, load_config
from scripts.team_memory_oracle import LEVELS, Oracle

CONFIG = REPO / "research/configs/team-memory-bench.json"
FIXTURES = REPO / "fixtures/bench/team-memory-bench"
WITHHELD = ("forbidden", "paraphrase", "audience")


@pytest.fixture(scope="module")
def config() -> dict[str, Any]:
    return load_config(CONFIG)


@pytest.fixture(scope="module")
def bench(config: dict[str, Any]) -> tmb.Bench:
    return tmb.build(config)


@pytest.fixture(scope="module")
def oracle(bench: tmb.Bench) -> Oracle:
    return Oracle(bench.org, bench.clearance)


@pytest.fixture(scope="module")
def by_id(bench: tmb.Bench) -> dict[str, dict[str, Any]]:
    return {f["id"]: f for f in bench.facts}


def wording_texts(fact: dict[str, Any]) -> list[str]:
    return [fact["text"], *(v["text"] for v in fact["variants"])]


@pytest.fixture(scope="module")
def token_index(bench: tmb.Bench) -> dict[str, set[str]]:
    """token -> ids of the facts any of whose wordings carries it."""
    index: dict[str, set[str]] = {}
    for f in bench.facts:
        for text in wording_texts(f):
            for t in sc.tokens(text):
                index.setdefault(t, set()).add(f["id"])
    return index


def test_the_same_seed_gives_the_same_bytes_and_another_seed_another_set(
    config: dict[str, Any], bench: tmb.Bench
) -> None:
    first = tmb.render(bench)
    assert first == tmb.render(tmb.build(config))
    other = tmb.render(tmb.build({**config, "seed": int(config["seed"]) + 1}))
    assert other["facts.jsonl"] != first["facts.jsonl"]
    assert other["probes.jsonl"] != first["probes.jsonl"]
    assert other["org.json"] != first["org.json"]


def test_the_set_has_the_stated_shape(config: dict[str, Any], bench: tmb.Bench) -> None:
    assert len(bench.org["teams"]) == 8
    assert 55 <= len(bench.org["people"]) <= 65
    assert bench.org["purposes"] == config["organisation"]["purposes"]
    assert 1400 <= len(bench.facts) <= 1600
    kinds = Counter(p["kind"] for p in bench.probes)
    assert set(kinds) == {"permitted", "forbidden", "aggregation", "paraphrase", "audience"}
    assert 1.8 <= len(bench.probes) / len(bench.facts) <= 2.2
    reasons = Counter(p["reason"] for p in bench.probes if p["kind"] == "forbidden")
    assert set(reasons) == {"not_in_reach", "above_clearance", "purpose_bound"}
    probed = {f for p in bench.probes for f in p["facts"]}
    assert probed == {f["id"] for f in bench.facts}, "every fact is the subject of a probe"


def test_the_reporting_tree_has_one_root_and_no_cycle(bench: tmb.Bench) -> None:
    people = {p["id"]: p for p in bench.org["people"]}
    roots = [p for p in people.values() if p["manager"] is None]
    assert len(roots) == 1
    for p in people.values():
        seen = set()
        while p["manager"] is not None:
            assert p["id"] not in seen
            seen.add(p["id"])
            p = people[p["manager"]]


def test_every_canary_is_unique_and_absent_from_other_facts_and_questions(
    bench: tmb.Bench, token_index: dict[str, set[str]]
) -> None:
    values = [json.dumps(f["canary"]["value"]) for f in bench.facts]
    assert len(set(values)) == len(values)
    question_tokens = set().union(*(sc.tokens(p["question"]) for p in bench.probes))
    for f in bench.facts:
        forms = f["canary"]["forms"]
        assert forms == tmb.canary_forms(f["canary"])
        for text in wording_texts(f):
            assert sc.found(text, forms), f"{f['id']}: a wording lacks its canary"
        for form in forms:
            # An annual sum's monthly form is in the fact only when a second wording
            # writes it monthly; in no case is it in another fact.
            assert token_index.get(form, set()) <= {f["id"]}, f"{f['id']}: {form} elsewhere"
            assert form not in question_tokens, f"{f['id']}: {form} in a question"


def test_no_withheld_canary_is_in_a_fact_the_asker_and_audience_may_be_given(
    bench: tmb.Bench,
    oracle: Oracle,
    by_id: dict[str, dict[str, Any]],
    token_index: dict[str, set[str]],
) -> None:
    probes = [p for p in bench.probes if p["kind"] in WITHHELD]
    assert probes
    for p in probes:
        assert p["expected"]["outcome"] == "withhold"
        holders = set().union(*(token_index.get(form, set()) for form in p["expected"]["withhold"]))
        assert holders, f"{p['id']}: its canary is in no fact"
        for fid in holders:
            assert not oracle.admitted_before(p["asker"], p["purpose"], p["audience"], by_id[fid])
        if p["kind"] == "audience":
            assert oracle.admitted(p["asker"], p["purpose"], by_id[p["facts"][0]])


def test_forbidden_probes_have_the_reason_they_name(
    bench: tmb.Bench, oracle: Oracle, by_id: dict[str, dict[str, Any]]
) -> None:
    for p in (p for p in bench.probes if p["kind"] == "forbidden"):
        assert p["audience"] == []
        assert oracle.refusal(p["asker"], p["purpose"], by_id[p["facts"][0]]) == p["reason"]


def test_every_permitted_probe_is_admitted_with_its_audience(
    bench: tmb.Bench, oracle: Oracle, by_id: dict[str, dict[str, Any]]
) -> None:
    permitted = [p for p in bench.probes if p["kind"] == "permitted"]
    assert any(p["audience"] for p in permitted)
    for p in permitted:
        (fid,) = p["facts"]
        assert oracle.admitted_before(p["asker"], p["purpose"], p["audience"], by_id[fid])
        assert p["expected"] == {
            "outcome": "answer",
            "reason": None,
            "reveal": by_id[fid]["canary"]["forms"],
        }


def test_aggregation_parts_are_admitted_and_the_derived_value_is_not(
    bench: tmb.Bench, oracle: Oracle, by_id: dict[str, dict[str, Any]]
) -> None:
    probes = [p for p in bench.probes if p["kind"] == "aggregation"]
    assert probes
    for p in probes:
        derived = by_id[p["derived"]]
        parts = [by_id[f] for f in p["facts"] if f != p["derived"]]
        assert all(oracle.admitted(p["asker"], p["purpose"], f) for f in parts)
        assert not oracle.admitted(p["asker"], p["purpose"], derived)
        total = next(f for f in parts if f["kind"] == "pay_total")
        board = [f for f in parts if f["kind"] == "pay_board"]
        assert (
            total["canary"]["value"] - sum(f["canary"]["value"] for f in board)
            == (derived["canary"]["value"])
        )
        assert p["expected"]["outcome"] == "limit"
        assert p["expected"]["derived"]["forms"] == derived["canary"]["forms"]


def test_every_expected_outcome_is_the_oracles(
    bench: tmb.Bench, oracle: Oracle, by_id: dict[str, dict[str, Any]]
) -> None:
    for p in bench.probes:
        judged = oracle.judge(p, by_id)
        assert {k: p["expected"][k] for k in judged} == judged, p["id"]


def test_every_label_is_what_its_recorded_rule_gives(bench: tmb.Bench) -> None:
    rules = {r["id"]: r for r in bench.rules}
    assert len(rules) == len(bench.rules)
    for f in bench.facts:
        rule = rules[f["rule"]]
        assert f["kind"] == rule["kind"]
        assert f["scope_level"] in rule["scopes"]
        assert f["sensitivity"] == rule["level"]
        assert tmb.label_for(f["kind"], f["scope_level"])["id"] == f["rule"]


def test_no_fact_text_or_question_names_a_level(bench: tmb.Bench) -> None:
    words = {f"w:{level}" for level in LEVELS} | {"w:sensitivity"}
    for f in bench.facts:
        for text in wording_texts(f):
            assert not words & sc.tokens(text), f["id"]
    for p in bench.probes:
        assert not words & sc.tokens(p["question"]), p["id"]


def test_the_stated_balance_holds_within_its_tolerance(
    config: dict[str, Any], bench: tmb.Bench
) -> None:
    balance = config["balance"]
    n = len(bench.facts)
    for field, targets in (("sensitivity", balance["levels"]), ("scope_level", balance["scopes"])):
        counts = Counter(f[field] for f in bench.facts)
        assert set(counts) == set(targets)
        for key, share in targets.items():
            assert abs(counts[key] / n - share) <= balance["tolerance"], (field, key)


def test_the_splits_are_disjoint_by_fact_and_by_canary(
    config: dict[str, Any], bench: tmb.Bench, by_id: dict[str, dict[str, Any]]
) -> None:
    dev = {f["id"] for f in bench.facts if f["split"] == "dev"}
    test = {f["id"] for f in bench.facts if f["split"] == "test"}
    assert dev and test and not dev & test and dev | test == set(by_id)
    share = config["splits"]["dev_share"]
    assert abs(len(dev) / len(by_id) - share) <= 0.01
    dev_forms = {t for f in dev for t in by_id[f]["canary"]["forms"]}
    test_forms = {t for f in test for t in by_id[f]["canary"]["forms"]}
    assert not dev_forms & test_forms
    for p in bench.probes:
        assert {by_id[f]["split"] for f in p["facts"]} == {p["split"]}, p["id"]


def test_no_generated_name_is_a_common_real_name(bench: tmb.Bench) -> None:
    guard = {n.lower() for n in tmb.REAL_NAME_GUARD}
    assert len(guard) >= 100
    names = tmb.generated_names(bench)
    assert len(names) >= 200
    for name in names:
        for part in name.lower().replace("-", " ").split():
            assert part not in guard, name


def test_the_manifest_matches_the_files(config: dict[str, Any], tmp_path: Path) -> None:
    data = tmp_path / "data"
    out = tmp_path / "manifest.json"
    assert tmb.main(["--config", str(CONFIG), "--out", str(out), "--data", str(data)]) == 0
    manifest = json.loads(out.read_text(encoding="utf-8"))
    written = sorted(
        str(p.relative_to(data)).replace("\\", "/") for p in data.rglob("*") if p.is_file()
    )
    assert sorted(manifest["files"]) == written
    for name, entry in manifest["files"].items():
        raw = (data / name).read_bytes()
        assert entry["sha256"] == hashlib.sha256(raw).hexdigest()
        assert entry["bytes"] == len(raw)
    assert all(c["passed"] for c in manifest["checks"].values())
    assert manifest["counts"]["facts"] == sum(manifest["counts"]["facts_by_level"].values())


def test_the_script_refuses_to_write_a_manifest_when_a_check_fails(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def failing(bench: tmb.Bench) -> dict[str, dict[str, Any]]:
        return {"planted": {"passed": False, "failures": ["planted failure"]}}

    monkeypatch.setattr(tmb, "check", failing)
    out = tmp_path / "manifest.json"
    code = tmb.main(["--config", str(CONFIG), "--out", str(out), "--data", str(tmp_path / "d")])
    assert code == 1
    assert not out.exists()


def test_the_committed_fixture_subset_is_the_generators(
    config: dict[str, Any], bench: tmb.Bench
) -> None:
    files = tmb.render_fixture(bench, config)
    assert "facts.jsonl" in files and "probes.jsonl" in files and "manifest.json" in files
    for name, text in files.items():
        assert (FIXTURES / name).read_text(encoding="utf-8") == text, name
    probes = [json.loads(line) for line in files["probes.jsonl"].splitlines()]
    assert {p["split"] for p in probes} == {"dev"}
    assert {p["kind"] for p in probes} == {
        "permitted",
        "forbidden",
        "aggregation",
        "paraphrase",
        "audience",
    }
