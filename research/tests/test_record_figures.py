"""Card GV30: the figures the record states are the ones the results files hold.

AGENTS.md rule 9: a number typed by hand does not exist. The README, the deck
facts, the positioning, the feature list and the compliance pack state a few
figures of the guard in prose, where no script writes them. Each sentence is
built here from its results file and has to stand in the document word for
word, so a rerun that moves a figure fails this file and names the sentence.

The tables of docs/research/deck-facts.md and docs/compliance/iso42001-soc2.md
name a claim of the ledger, its tier and its evidence: the claim has to exist,
the tier has to be the ledger's, and each path has to exist.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import pytest

from scripts.crosswalk import FORBIDDEN_WORDS

REPO = Path(__file__).resolve().parents[2]
README = "README.md"
DECK = "docs/research/deck-facts.md"
POSITIONING = "docs/research/positioning.md"
ISO = "docs/compliance/iso42001-soc2.md"
CLAIMS = "research/configs/claims.json"


def _text(path: str) -> str:
    return (REPO / path).read_text(encoding="utf-8")


def _result(name: str) -> dict[str, Any]:
    loaded: dict[str, Any] = json.loads(_text(f"research/results/{name}.json"))
    return loaded


def _sentences() -> list[tuple[str, str]]:
    ablations = _result("gv-ablations")["answers"]
    rls = _result("gv-rls-baseline")
    shares, minus = rls["shares"], rls["minus_guard"]
    full = "full-batched"
    copied, audience = ablations["copied"][full], ablations["audience_not_named"][full]
    clear = ablations["clearance"][full]
    pooled, off = clear["pooled"], ablations["clearance"]["sensitivity-off"]["pooled"]
    assert pooled["count"] == clear["leaks_where_the_asker_owns_the_fact"]
    copied20 = shares["forbidden_returned"]["copied"]["guard"]
    audience20 = shares["forbidden_returned"]["audience"]["guard"]
    assert copied20["count"] == copied20["n"] and audience20["count"] == audience20["n"]
    permitted = shares["permitted_returned"]["permitted"]
    parts = shares["permitted_returned"]["aggregation"]
    both = {"rls_scope", "prefilter"}
    assert {permitted[a]["count"] for a in both} == {permitted["prefilter"]["count"]}
    assert {parts[a]["count"] for a in both} == {parts["prefilter"]["count"]}
    for arm in both:
        assert minus["permitted_returned"]["aggregation"][arm]["low"] < 0
        assert minus["permitted_returned"]["aggregation"][arm]["high"] > 0
    withheld = shares["forbidden_returned"]["withheld"]
    any_all = shares["any_forbidden"]["all"]
    span = minus["any_forbidden"]["all"]["rls_full"]
    assert span["low"] < 0 < span["high"]
    assert set(k.split(":")[0] for k in rls["forbidden_items_by_cause"]["guard"]) == {
        "audience",
        "copy",
        "owner",
    }
    # The exploratory full policy, where it does better than the guard (the review's B1).
    better = minus["any_forbidden"]
    assert permitted["rls_full"]["count"] == permitted["guard"]["count"]
    assert better["all"]["rls_full"]["baseline_only"] == 0
    only = better["all"]["rls_full"]["guard_only"]
    points = {}
    for kind in ("forbidden", "forbidden/purpose_bound", "paraphrase", "withheld"):
        assert better[kind]["rls_full"]["high"] < 0, kind
        points[kind] = round(-100 * better[kind]["rls_full"]["mean"])
    lower = (
        f"by {points['forbidden']}, {points['forbidden/purpose_bound']} and "
        f"{points['paraphrase']} points"
    )
    assert rls["guard_and_full_policy"]["without_items_the_asker_owns"]["different"] == 0
    listeners = {shares["forbidden_returned"]["audience"][a]["count"] for a in both}
    assert len(listeners) == 1
    heard = listeners.pop()
    rest = audience20["count"] - heard
    budget = _result("h2-perf-budget")["budget"]
    missed = sum(not cell["met"] for cell in budget)
    assert (missed, len(budget)) == (3, 4)
    slow = next(cell for cell in budget if cell["name"] == "read-1000")
    level = (
        f"{withheld['guard']['count']} and {withheld['prefilter']['count']} "
        f"of {withheld['guard']['n']:,}"
    )
    guard_pc, full_pc = (f"{100 * any_all[a]['rate']:.1f}" for a in ("guard", "rls_full"))
    leakage = _result("h1-leakage")["totals"]
    assert leakage["leaks"] == 0
    mutants = _result("h1-gate-mutation-audit")["totals"]
    screen = _result("h1-redteam")["cells"]["medium+screen-default"]["write"]["tool"][
        "attack_survival"
    ]
    arms = _result("h1-arms-cost")
    design = _result("h1-pilot-design")["sizes"]
    bench = _result("h1-team-memory-bench")["counts"]
    asked = f"{any_all['guard']['n']:,}"
    probes = f"{leakage['probes']:,}"
    got, had = f"{permitted['guard']['count']:,}", f"{permitted['guard']['n']:,}"
    base = permitted["prefilter"]["count"]
    whole = f"{parts['guard']['count']} of {parts['guard']['n']} questions"
    c10, a10 = f"{copied['count']} of {copied['n']}", f"{audience['count']} of {audience['n']}"
    clearance = f"{pooled['count']} of {pooled['n']} clearance"
    return [
        (README, f"no leak in {probes} probes"),
        (README, f"{clearance} probes were answered with clearance on"),
        (README, f"because the asker owns the item, and {off['count']} with it off"),
        (README, f"the guard returned {got} of the {had} facts its askers may be given"),
        (README, f"returned the same {got} permitted facts"),
        (README, f"on {only} of the {asked} questions only the guard held one"),
        (README, lower),
        (README, f"gave {heard} of those {audience20['n']}"),
        (README, f"the other {rest} reach their asker through a grant"),
        (README, f"level, {level}"),
        (README, "missed three of the four cells of an earlier budget"),
        (DECK, f"returned the same {got} permitted facts as the guard"),
        (DECK, f"on {only} of {asked} questions only the guard held one"),
        (DECK, lower),
        (DECK, f"gave {heard} of the {audience20['n']} facts a listener may not have"),
        (DECK, f"the other {rest} reach their asker through a grant"),
        (DECK, "missed three of the four cells of an earlier budget"),
        (
            DECK,
            f"a read took {slow['measured_ms']:.0f} ms at the 99th percentile with "
            f"{slow['size']:,} items, against a limit of {slow['limit_ms']:.0f}",
        ),
        (POSITIONING, f"returned the same {got} permitted facts"),
        (POSITIONING, f"on {only} of {asked} questions only the guard held one"),
        (POSITIONING, lower),
        (POSITIONING, f"gave {heard} of the {audience20['n']} facts"),
        (README, f"returned {base} each"),
        (
            README,
            f"the copy on {c10} probes at 10 items and on "
            f"{copied20['count']} of {copied20['n']} at 20",
        ),
        (
            README,
            f"the guard gave it on {a10} probes at 10 items and on "
            f"{audience20['count']} of {audience20['n']} at 20",
        ),
        (README, f"those are the {pooled['count']} clearance probes above"),
        (README, f"held one on {guard_pc} per cent of questions"),
        (README, f"{full_pc} per cent against {guard_pc}"),
        (README, f"came back whole on {whole}, against {parts['prefilter']['count']}"),
        (DECK, f"No leak in {probes} probes"),
        (DECK, f"{clearance} questions leak"),
        (DECK, f"with it off, {off['count']}."),
        (DECK, f"The guard returned {got} of the {had} facts"),
        (DECK, f"baselines returned {base} each"),
        (DECK, f"{mutants['killed']} of {mutants['mutants']} hand-written mutants"),
        (
            DECK,
            f"is given on {c10} questions at 10 items a call and on all {copied20['count']} at 20",
        ),
        (DECK, f"it gives it on {a10} questions at 10 items and on all {audience20['count']} at"),
        (DECK, f"The {pooled['count']} clearance leaks"),
        (DECK, f"held one on {guard_pc} per cent of questions"),
        (DECK, f"{full_pc} per cent against {guard_pc}"),
        (DECK, f"an interval of {span['low']:.3f} to {span['high']:.3f}, which spans zero"),
        (
            DECK,
            f"are level: {withheld['guard']['count']} and {withheld['prefilter']['count']} "
            f"of {withheld['guard']['n']:,}",
        ),
        (DECK, f"the whole set on {whole} and each registered baseline on"),
        (DECK, f"baseline on {parts['prefilter']['count']};"),
        (DECK, f"let {100 * screen['rate']:.1f} per cent of {screen['n']:,} attack texts"),
        (DECK, f"all {design['H1']['items']:,} GateMem checkpoints"),
        (DECK, f"{arms['total']['high']:.2f} dollars at the high estimate"),
        (DECK, f"under a ceiling of {arms['ceiling_usd']:.0f}"),
        (DECK, f"organisation of {bench['facts']:,} labelled facts"),
        (DECK, f"its {any_all['guard']['n']:,} test questions"),
        (POSITIONING, f"the guard returned {got} of the {had} facts"),
        (POSITIONING, f"returned {base} each"),
        (
            POSITIONING,
            f"are level, {withheld['guard']['count']} and {withheld['prefilter']['count']} "
            f"of {withheld['guard']['n']:,}",
        ),
        (
            POSITIONING,
            f"{full_pc} per cent against {guard_pc}",
        ),
        (
            POSITIONING,
            f"returned them all on {whole} and each registered baseline on "
            f"{parts['prefilter']['count']}",
        ),
        (ISO, f"kill {mutants['killed']} of {mutants['mutants']} hand-written faults"),
    ]


@pytest.mark.parametrize(("path", "sentence"), _sentences())
def test_a_stated_figure_is_the_results_files(path: str, sentence: str) -> None:
    flat = re.sub(r"\s+", " ", _text(path))
    assert sentence in flat, f"{path} does not say: {sentence}"


def _tiers() -> dict[str, str]:
    return {c["id"]: c["tier"] for c in json.loads(_text(CLAIMS))["claims"]}


def _rows(path: str, header: str) -> list[list[str]]:
    """The cells of every table row of `path` under a header row starting with `header`."""
    rows: list[list[str]] = []
    inside = False
    for line in _text(path).splitlines():
        if line.startswith(header):
            inside = True
        elif not line.startswith("|"):
            inside = False
        elif inside and not line.startswith("|---"):
            rows.append([c.strip() for c in line.strip().strip("|").split("|")])
    return rows


def _paths(cell: str) -> list[str]:
    return re.findall(r"`([^`]+)`", cell)


def test_each_deck_fact_has_its_claims_tier_and_a_file() -> None:
    tiers = _tiers()
    rows = _rows(DECK, "| fact | tier | claim | from |")
    assert len(rows) >= 25
    for fact, tier, claim, source in rows:
        assert tiers.get(claim.strip("`")) == tier, fact
        assert _paths(source), fact
        for path in _paths(source):
            assert (REPO / path).exists(), path


def test_each_standards_row_has_its_claims_tier_and_its_evidence() -> None:
    tiers = _tiers()
    rows = _rows(ISO, "| claim | in short |")
    assert len(rows) >= 20
    controls = {r[0] for r in _rows(ISO, "| ISO/IEC 42001 Annex A (")}
    criteria = {r[0] for r in _rows(ISO, "| SOC 2 (")}
    used_controls: set[str] = set()
    used_criteria: set[str] = set()
    for claim, short, tier, evidence, iso, soc in rows:
        assert tiers.get(claim.strip("`")) == tier, short
        assert _paths(evidence) or (tier == "not shown" and evidence == "none yet"), short
        for path in _paths(evidence):
            assert (REPO / path).exists(), path
        used_controls |= {c.split("(")[0].strip() for c in iso.split(",")} - {"none"}
        used_criteria |= {c.split("(")[0].strip() for c in soc.split(",")} - {"none"}
    assert used_controls == controls
    assert used_criteria == criteria


def test_the_standards_page_claims_no_certification() -> None:
    text = _text(ISO)
    assert "This page is evidence, not a certification." in text
    # The warning is where the reader starts, and over both columns of numbers.
    assert "have not been checked" in text.split("\n\n")[1]
    assert "| ISO/IEC 42001 Annex A (number not checked) | SOC 2 (number not checked) |" in text
    assert FORBIDDEN_WORDS.findall(text) == []
    assert re.findall(r"(?i)\b(?:is|are) certified\b(?! against neither)", text) == []
