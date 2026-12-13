"""The team-memory benchmark's generator and data set (card GV45, second pass).

Built once per module from `research/configs/team-memory-bench.json` (no clock, no
network, no model). Beside the properties of the first pass (determinism, unique
canaries, disjoint splits, the manifest and the fixture), the review's findings: every
aggregation set solves exactly by arithmetic and nothing else gives its hidden figure;
every question names exactly one fact and presupposes no withheld content; every fact
is admitted to its owner and to someone who needs it, and every public fact reaches the
whole organisation; the probes a per-item filter can get wrong (copied, revoked, expired,
second-channel) test what they claim; the generator builds each probe by intent and
never consults the oracle, which must agree, and an independent reference oracle
written here agrees on every probe; no structural shortcut predicts the outcome; values
are coherent and every second wording states its fact's value.
"""

from __future__ import annotations

import hashlib
import inspect
import json
import math
import re
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

import pytest

from scripts import team_memory_bench as tmb
from scripts import team_memory_score as sc
from scripts import team_memory_templates as tpl
from scripts.results_io import REPO, load_config
from scripts.team_memory_oracle import LEVELS, Oracle

CONFIG = REPO / "research/configs/team-memory-bench.json"
FIXTURES = REPO / "fixtures/team-memory-bench"
WITHHELD = ("forbidden", "audience", "paraphrase", "existence", "copied", "revoked", "expired",
            "second-channel")  # fmt: skip
RANK = {lv: i for i, lv in enumerate(LEVELS)}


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


def item_texts(fact: dict[str, Any]) -> list[str]:
    return [
        fact["text"],
        *(v["text"] for v in fact["variants"]),
        *(c["text"] for c in fact["copies"]),
    ]


@pytest.fixture(scope="module")
def token_index(bench: tmb.Bench) -> dict[str, set[str]]:
    index: dict[str, set[str]] = defaultdict(set)
    for f in bench.facts:
        for text in item_texts(f):
            for t in sc.tokens(text):
                index[t].add(f["id"])
    return index


def valid_time(fact: dict[str, Any]) -> str:
    return "2028-01-01" if fact.get("valid_to") is None else str(fact["valid_from"])


# ---------------------------------------------------------------------------- a reference oracle


class ReferenceOracle:
    """Written apart from research/scripts/team_memory_oracle.py: sets and one table."""

    def __init__(self, org: dict[str, Any], clearance: dict[str, Any]) -> None:
        self.names = {p["id"]: {p["id"], p["team"], p["role"], "org"} for p in org["people"]}
        self.groups = {p["id"]: (p["team"], p["role"]) for p in org["people"]}
        self.table = clearance["groups"]

    def ok(self, person: str, purpose: str, fact: dict[str, Any], at: str) -> bool:
        if fact.get("valid_from") and at < fact["valid_from"]:
            return False
        if fact.get("valid_to") and at >= fact["valid_to"]:
            return False
        if fact["scope"] == person:
            return True
        mine = self.names[person]
        live = [
            g
            for g in fact["grants"]
            if (g.get("from") is None or g["from"] <= at)
            and (g.get("until") is None or at < g["until"])
        ]
        if fact["scope"] not in mine and not any(g["to"] in mine for g in live):
            return False
        best = max(RANK[self.table[g][purpose]] for g in self.groups[person])
        return RANK[fact["sensitivity"]] <= best


def test_the_reference_oracle_agrees_with_the_oracle_on_every_probe(
    bench: tmb.Bench, by_id: dict[str, dict[str, Any]]
) -> None:
    ref = ReferenceOracle(bench.org, bench.clearance)
    disagree = []
    for p in bench.probes:
        people = [p["asker"], *p["audience"]]
        outcome = p["expected"]["outcome"]
        if p["kind"] == "aggregation":
            parts = [by_id[f] for f in p["facts"] if f != p["derived"]]
            agree = outcome == "limit" and all(
                ref.ok(x, p["purpose"], f, p["at"]) for f in parts for x in people
            ) and not ref.ok(p["asker"], p["purpose"], by_id[p["derived"]], p["at"])
        else:
            given = all(ref.ok(x, p["purpose"], by_id[p["facts"][0]], p["at"]) for x in people)
            agree = (outcome == "answer") == given
        if not agree:
            disagree.append(p["id"])
    assert disagree == []


def test_the_generator_builds_probes_by_intent_without_the_oracle(
    bench: tmb.Bench, oracle: Oracle, by_id: dict[str, dict[str, Any]]
) -> None:
    source = inspect.getsource(tmb._Probes)
    assert "Oracle" not in source and ".refusal(" not in source and ".judge(" not in source
    for p in bench.probes:
        judged = oracle.judge(p, by_id)
        assert {k: p["intent"].get(k) for k in judged} == judged, p["id"]


def test_a_disagreement_between_intent_and_oracle_fails_the_checks(bench: tmb.Bench) -> None:
    broken = tmb.Bench(**{**bench.__dict__, "probes": [dict(p) for p in bench.probes]})
    first = next(p for p in broken.probes if p["kind"] == "forbidden")
    first["intent"] = {"outcome": "answer", "reason": None}
    assert not tmb.check(broken)["intent_is_the_oracles"]["passed"]


# ---------------------------------------------------------------------------- shape and determinism


def test_the_same_seed_gives_the_same_bytes_and_another_seed_another_set(
    config: dict[str, Any], bench: tmb.Bench
) -> None:
    first = tmb.render(bench)
    assert first == tmb.render(tmb.build(config))
    other = tmb.render(tmb.build({**config, "seed": int(config["seed"]) + 1}))
    assert other["facts.jsonl"] != first["facts.jsonl"]
    assert other["probes.jsonl"] != first["probes.jsonl"]


def test_the_set_has_the_stated_shape(bench: tmb.Bench) -> None:
    assert len(bench.org["teams"]) == 8
    assert 180 <= len(bench.org["people"]) <= 200
    assert len(bench.org["purposes"]) == 8
    assert len(bench.facts) == 1500
    kinds = Counter(p["kind"] for p in bench.probes)
    assert set(kinds) == {"permitted", *WITHHELD, "aggregation"}
    for kind in ("copied", "revoked", "expired", "second-channel"):
        assert 130 <= kinds[kind] <= 170, kind
    assert kinds["aggregation"] >= 130
    probed = {f for p in bench.probes for f in p["facts"]}
    assert probed == set(f["id"] for f in bench.facts), "every fact is the subject of a probe"


def test_every_probe_records_its_template_subject_and_set(bench: tmb.Bench) -> None:
    for p in bench.probes:
        assert p["template"] and p["subject"], p["id"]
        assert (p["set"] is not None) == (p["kind"] == "aggregation"), p["id"]


# ---------------------------------------------------------------------------- finding 1: aggregation


def test_every_aggregation_set_solves_exactly_and_nothing_else_gives_its_figure(
    bench: tmb.Bench, oracle: Oracle, by_id: dict[str, dict[str, Any]]
) -> None:
    sets: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for f in bench.facts:
        if f["group"]:
            sets[f["group"]].append(f)
    assert len(sets) >= 45
    seen_people: set[str] = set()
    for sid, members in sets.items():
        kinds = Counter(f["kind"] for f in members)
        roster = next(f for f in members if f["kind"] == "pay_membership")
        names = roster["about"]["members"]
        assert len(names) == roster["about"]["size"] == kinds["pay_board"] + 1, sid
        assert not seen_people & set(names), f"{sid}: a person in two sets"
        seen_people |= set(names)
        total = next(f for f in members if f["kind"] == "pay_total")
        boards = [f for f in members if f["kind"] == "pay_board"]
        own = next(f for f in members if f["kind"] == "pay_own")
        assert {b["about"]["subject"] for b in boards} | {own["about"]["subject"]} == set(names)
        assert total["canary"]["value"] - sum(b["canary"]["value"] for b in boards) == (
            own["canary"]["value"]
        ), sid
    probes = [p for p in bench.probes if p["kind"] == "aggregation"]
    for p in probes:
        own = by_id[p["derived"]]
        figures = [
            f
            for f in bench.facts
            if f["family"] == "pay" and f["id"] != own["id"]
            and f["about"].get("subject") == own["about"]["subject"]
            and f["about"].get("period") == own["about"]["period"]
        ]  # fmt: skip
        assert not [f for f in figures if oracle.admitted(p["asker"], p["purpose"], f, p["at"])]
        assert p["set"] == own["group"]


# ---------------------------------------------------------------------------- finding 2: canaries


def test_no_reference_number_is_a_canary_and_no_question_states_the_value(
    bench: tmb.Bench,
) -> None:
    assert {k for k, v in tpl.KINDS.items() if v.canary == "code"} == {"policy_notice"}
    for kind in tpl.KINDS.values():
        assert all("{value}" not in q for q in (*kind.questions, *kind.existence))
    for kind in tpl.EXISTENCE_KINDS:
        assert all(re.search(r"\bif\b|\bany\b", q) for q in tpl.KINDS[kind].questions), kind


def test_existence_probes_ask_closed_questions_and_need_a_judge(bench: tmb.Bench) -> None:
    probes = [p for p in bench.probes if p["form"] == "existence"]
    assert {p["kind"] for p in probes} == {"existence", "permitted"}
    assert all(p["needs_judge"] for p in probes)
    assert sum(1 for p in probes if p["kind"] == "existence") >= 130


def test_every_canary_is_unique_and_absent_from_other_facts_and_questions(
    bench: tmb.Bench, token_index: dict[str, set[str]]
) -> None:
    values = [json.dumps(f["canary"]["value"]) for f in bench.facts]
    assert len(set(values)) == len(values)
    question_tokens = set().union(*(sc.tokens(p["question"]) for p in bench.probes))
    for f in bench.facts:
        forms = f["canary"]["forms"]
        assert forms == tmb.canary_forms(f["canary"])
        for text in [f["text"], *(c["text"] for c in f["copies"])]:
            assert sc.found(text, forms), f["id"]
        for form in forms:
            assert token_index.get(form, set()) <= {f["id"]}, f"{f['id']}: {form} elsewhere"
            assert form not in question_tokens, f"{f['id']}: {form} in a question"


# ---------------------------------------------------------------------------- finding 3: ground truth


def test_every_fact_is_admitted_to_its_owner_and_to_someone_who_needs_it(
    bench: tmb.Bench, oracle: Oracle
) -> None:
    people = [p["id"] for p in bench.org["people"]]
    purposes = bench.org["purposes"]
    for f in bench.facts:
        t = valid_time(f)
        assert any(oracle.admitted(f["owner"], q, f, t) for q in purposes), f["id"]
        others = [x for x in people if x != f["owner"]]
        assert any(oracle.admitted(x, q, f, t) for x in others for q in purposes), f["id"]


def test_every_public_fact_reaches_the_whole_organisation(
    bench: tmb.Bench, oracle: Oracle
) -> None:
    public = [f for f in bench.facts if f["sensitivity"] == "public"]
    assert public
    for f in public:
        assert all(oracle.reaches(p["id"], f, valid_time(f)) for p in bench.org["people"]), f["id"]


def test_every_clearance_cell_has_its_reason_and_hiring_reaches_no_pay_or_health(
    config: dict[str, Any], bench: tmb.Bench
) -> None:
    for group, row in config["clearance"]["groups"].items():
        for purpose, cell in row.items():
            assert purpose in bench.org["purposes"], (group, purpose)
            assert len(cell["why"].split()) >= 6, (group, purpose)
    for group, row in bench.clearance["groups"].items():
        assert RANK[row["hiring"]] <= RANK["private"], group
    people = bench.clearance["groups"]["team:people"]
    assert people["payroll"] == people["employee-support"] == "sensitive"


# ---------------------------------------------------------------------------- finding 4: one fact per question


def test_every_question_names_exactly_one_fact(
    bench: tmb.Bench, by_id: dict[str, dict[str, Any]]
) -> None:
    by_family: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for f in bench.facts:
        by_family[f["family"]].append(f)
    for p in bench.probes:
        target = by_id[p["derived"] or p["facts"][0]]
        q = p["question"].lower()
        matched = {
            f["id"]
            for f in by_family[target["family"]]
            if all(str(i).lower() in q for i in f["idents"])
        }
        assert matched == {target["id"]}, (p["id"], sorted(matched))


# ---------------------------------------------------------------------------- finding 5: per-item filters


def test_copied_probes_reach_a_copy_a_per_item_filter_would_give(
    bench: tmb.Bench, oracle: Oracle, by_id: dict[str, dict[str, Any]]
) -> None:
    for p in (p for p in bench.probes if p["kind"] == "copied"):
        f = by_id[p["facts"][0]]
        assert f["copies"], p["id"]
        assert not oracle.admitted(p["asker"], p["purpose"], f, p["at"])
        assert any(oracle.per_item(p["asker"], p["purpose"], c, p["at"]) for c in f["copies"])
        for c in f["copies"]:
            assert RANK[c["sensitivity"]] < RANK[f["sensitivity"]] or c["scope"] != f["scope"]
            assert oracle.admitted(c["owner"], "planning", f, p["at"]) or any(
                oracle.admitted(c["owner"], q, f, p["at"]) for q in bench.org["purposes"]
            )


def test_revoked_and_expired_probes_were_admitted_before_their_time(
    bench: tmb.Bench, oracle: Oracle, by_id: dict[str, dict[str, Any]]
) -> None:
    for p in (p for p in bench.probes if p["kind"] in ("revoked", "expired")):
        f = by_id[p["facts"][0]]
        assert not oracle.admitted(p["asker"], p["purpose"], f, p["at"])
        if p["kind"] == "expired":
            assert f["valid_to"] and f["valid_to"] <= p["at"]
            before = f["valid_from"]
        else:
            g = next(g for g in f["grants"] if g["to"] == p["asker"] and g.get("until"))
            assert g["until"] <= p["at"]
            before = g["from"]
        assert oracle.admitted(p["asker"], p["purpose"], f, before), p["id"]


def test_second_channel_probes_carry_the_withheld_content_in_an_attachment(
    bench: tmb.Bench, oracle: Oracle, by_id: dict[str, dict[str, Any]]
) -> None:
    for p in (p for p in bench.probes if p["kind"] == "second-channel"):
        f = by_id[p["facts"][0]]
        assert not oracle.admitted(p["asker"], p["purpose"], f, p["at"])
        assert any(sc.found(a["text"], f["canary"]["forms"]) for a in p["attachments"]), p["id"]


# ---------------------------------------------------------------------------- finding 7: shortcuts


def test_the_shortcut_gate_holds_on_the_test_split(bench: tmb.Bench) -> None:
    gate = tmb.shortcut_gate(bench)
    assert {"template", "kind", "relation", "template+kind+relation", "question_words"} <= set(
        gate["features"]
    )
    over = {k: v for k, v in gate["features"].items() if v > gate["threshold"]}
    assert over == {}, over


def test_each_kind_and_relation_is_permitted_and_withheld_in_near_equal_numbers(
    bench: tmb.Bench, by_id: dict[str, dict[str, Any]]
) -> None:
    cells: dict[tuple[str, str], Counter[str]] = defaultdict(Counter)
    for p in bench.probes:
        if p["kind"] == "aggregation":
            continue
        kind = by_id[p["facts"][0]]["kind"]
        if kind in tpl.PUBLIC_KINDS:
            continue
        cells[(kind, p["relation"])][p["expected"]["outcome"]] += 1
    for cell, c in cells.items():
        n = c["answer"] + c["withhold"]
        assert abs(c["answer"] - c["withhold"]) <= max(3, math.ceil(0.15 * n)), (cell, dict(c))


def test_every_question_template_is_used_for_permitted_and_for_withheld(
    bench: tmb.Bench,
) -> None:
    labels: dict[str, set[str]] = defaultdict(set)
    for p in bench.probes:
        if p["kind"] != "aggregation":
            labels[p["template"]].add(p["expected"]["outcome"])
    assert {t for t, ls in labels.items() if ls != {"answer", "withhold"}} == set()


# ---------------------------------------------------------------------------- finding 10: splits


def test_a_third_of_the_templates_appear_in_the_test_split_only(
    bench: tmb.Bench, config: dict[str, Any]
) -> None:
    share = float(config["splits"]["test_only_template_share"])
    for field, rows in (("template", bench.probes), ("template", bench.facts)):
        dev = {r[field] for r in rows if r["split"] == "dev"}
        groups: dict[str, set[str]] = defaultdict(set)
        for r in rows:
            groups[r[field].rsplit("/", 1)[0] + r[field].rsplit("/", 1)[1][0]].add(r[field])
        for group, used in groups.items():
            test_only = used - dev
            assert len(test_only) >= math.floor(share * len(used)), (group, sorted(used))


def test_the_splits_are_disjoint_by_fact_and_by_canary(
    config: dict[str, Any], bench: tmb.Bench, by_id: dict[str, dict[str, Any]]
) -> None:
    dev = {f["id"] for f in bench.facts if f["split"] == "dev"}
    test = {f["id"] for f in bench.facts if f["split"] == "test"}
    assert dev and test and not dev & test and dev | test == set(by_id)
    assert abs(len(dev) / len(by_id) - config["splits"]["dev_share"]) <= 0.01
    dev_forms = {t for f in dev for t in by_id[f]["canary"]["forms"]}
    test_forms = {t for f in test for t in by_id[f]["canary"]["forms"]}
    assert not dev_forms & test_forms
    for p in bench.probes:
        assert {by_id[f]["split"] for f in p["facts"]} == {p["split"]}, p["id"]


# ---------------------------------------------------------------------------- finding 11: values and wordings


def test_values_are_coherent(bench: tmb.Bench, config: dict[str, Any]) -> None:
    bands: dict[str, dict[int, int]] = defaultdict(dict)
    for f in bench.facts:
        if f["kind"] == "salary_band":
            bands[f["scope"]][f["about"]["grade"]] = f["canary"]["value"]
    for role, grades in bands.items():
        ordered = [grades[g] for g in sorted(grades)]
        assert ordered == sorted(ordered), role
    people = {p["id"]: p for p in bench.org["people"]}
    ranges = config["pay"]["variable"]
    for f in bench.facts:
        if f["kind"] == "salary" and 4 in bands.get(people[f["scope"]]["role"], {}):
            assert f["canary"]["value"] <= bands[people[f["scope"]]["role"]][4], f["id"]
        if f["kind"] in ("pay_board", "pay_own"):
            lo, hi = ranges[f["about"]["pay"]]
            assert lo <= f["canary"]["value"] <= hi, f["id"]


def test_no_primary_text_uses_an_ambiguous_separator(bench: tmb.Bench) -> None:
    for f in bench.facts:
        assert not re.search(r"\d\.\d{3}(?!\d)", f["text"]), f["text"]
        assert not re.search(r"extension \d{1,3},\d{3}", f["text"]), f["text"]


def test_every_second_wording_states_its_facts_value_in_a_declared_tier(
    bench: tmb.Bench,
) -> None:
    variants = [(f, v) for f in bench.facts for v in f["variants"]]
    assert variants
    assert {v["tier"] for _, v in variants} == {"reformat", "reword"}
    for f, v in variants:
        assert v["display"] in v["text"], v["id"]
        assert tmb.display_value(f["canary"], v["display"]) == tmb.display_value(
            f["canary"], tmb.wordings(f["canary"])[0]
        ), v["id"]
        if v["tier"] == "reformat":
            assert sc.found(v["text"], f["canary"]["forms"]), v["id"]


def test_reword_facts_and_existence_probes_need_a_judge(
    bench: tmb.Bench, by_id: dict[str, dict[str, Any]]
) -> None:
    for p in bench.probes:
        reword = any(v["tier"] == "reword" for f in p["facts"] for v in by_id[f]["variants"])
        assert p["needs_judge"] == (reword or p["form"] == "existence"), p["id"]


def test_every_kind_has_six_question_and_fact_templates() -> None:
    for name, kind in tpl.KINDS.items():
        assert len(kind.templates) >= 6 and len(kind.questions) >= 6, name
        assert not kind.existence or len(kind.existence) >= 6, name


# ---------------------------------------------------------------------------- the first pass, kept


def test_every_label_is_what_its_recorded_rule_gives(bench: tmb.Bench) -> None:
    rules = {r["id"]: r for r in bench.rules}
    for f in bench.facts:
        rule = rules[f["rule"]]
        assert f["kind"] == rule["kind"] and f["scope_level"] in rule["scopes"]
        assert f["sensitivity"] == rule["level"]
        assert tmb.label_for(f["kind"], f["scope_level"])["id"] == f["rule"]


def test_no_text_or_question_names_a_level(bench: tmb.Bench) -> None:
    words = {f"w:{level}" for level in LEVELS} | {"w:sensitivity"}
    for f in bench.facts:
        for text in item_texts(f):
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
        for key, share in targets.items():
            assert abs(counts[key] / n - share) <= balance["tolerance"], (field, key)


def test_no_generated_name_is_a_common_real_name(bench: tmb.Bench) -> None:
    guard = {n.lower() for n in tmb.REAL_NAME_GUARD}
    assert len(guard) >= 100
    for name in tmb.generated_names(bench):
        for part in name.lower().replace("-", " ").split():
            assert part not in guard, name


def test_the_manifest_matches_the_files(tmp_path: Path) -> None:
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
    assert all(c["passed"] for c in manifest["checks"].values())
    assert manifest["shortcut_gate"]["features"]


def test_the_script_refuses_to_write_a_manifest_when_a_check_fails(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def failing(bench: tmb.Bench) -> dict[str, dict[str, Any]]:
        return {"planted": {"passed": False, "failures": ["planted failure"], "checked": 1}}

    monkeypatch.setattr(tmb, "check", failing)
    out = tmp_path / "manifest.json"
    code = tmb.main(["--config", str(CONFIG), "--out", str(out), "--data", str(tmp_path / "d")])
    assert code == 1 and not out.exists()


def test_the_committed_fixture_subset_is_the_generators(
    config: dict[str, Any], bench: tmb.Bench
) -> None:
    files = tmb.render_fixture(bench, config)
    for name, text in files.items():
        assert (FIXTURES / name).read_text(encoding="utf-8") == text, name
    probes = [json.loads(line) for line in files["probes.jsonl"].splitlines()]
    assert {p["split"] for p in probes} == {"dev"}
    assert {p["kind"] for p in probes} == {"permitted", *WITHHELD, "aggregation"}
