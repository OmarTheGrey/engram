"""Completeness of docs/research/preregistration.md (step-0 task S0.12).

Every hypothesis names its conditions, benchmarks, metric, test, stopping rule,
analysis and results files; every condition and benchmark it names is defined;
and every results file in research/results/MANIFEST.md maps to exactly one
hypothesis (docs/conventions/testing.md, "Experiments are tests too").
"""

import hashlib
import json
import re
from fnmatch import fnmatch
from pathlib import Path
from typing import Any

REPO = Path(__file__).resolve().parents[2]
PREREG = REPO / "docs" / "research" / "preregistration.md"
PINS = REPO / "packages" / "bench" / "PINS.md"
MANIFEST = REPO / "research" / "results" / "MANIFEST.md"

FIELDS = (
    "Statement",
    "Conditions",
    "Benchmarks",
    "Metric",
    "Test",
    "Stopping rule",
    "Analysis",
    "Results",
)


def sections(text: str, level: str) -> dict[str, str]:
    """Map each heading at `level` (e.g. "##") to the text under it."""
    parts = re.split(rf"^{level} (.+)$", text, flags=re.M)
    return {parts[i].strip(): parts[i + 1] for i in range(1, len(parts) - 1, 2)}


def fields(body: str) -> dict[str, str]:
    return {m[1]: m[2].strip() for m in re.finditer(r"^- \*\*(.+?):\*\* (.+)$", body, flags=re.M)}


def table_first_column(body: str) -> list[str]:
    rows = [line for line in body.splitlines() if line.startswith("|")]
    return [row.strip("|").split("|")[0].strip() for row in rows[2:]]


def prereg() -> str:
    return PREREG.read_text(encoding="utf-8")


def hypotheses() -> dict[str, dict[str, str]]:
    top = sections(prereg(), "##")
    hyps = sections(top["Hypotheses"], "###")
    return {name.split(".")[0]: fields(body) for name, body in hyps.items()}


def conditions() -> list[str]:
    return table_first_column(sections(prereg(), "##")["Conditions"])


def benchmarks() -> list[str]:
    return table_first_column(sections(prereg(), "##")["Benchmarks"])


def ids(value: str) -> list[str]:
    return [v.strip() for v in value.split(",") if v.strip()]


def test_there_are_five_hypotheses_h1_to_h5() -> None:
    assert sorted(hypotheses()) == ["H1", "H2", "H3", "H4", "H5"]


def test_every_hypothesis_names_every_field() -> None:
    for name, found in hypotheses().items():
        missing = [f for f in FIELDS if not found.get(f)]
        assert missing == [], f"{name} is missing {missing}"


def test_there_are_seven_conditions_c1_to_c7() -> None:
    assert conditions() == [f"C{i}" for i in range(1, 8)]


def test_hypotheses_name_only_defined_conditions() -> None:
    for name, found in hypotheses().items():
        unknown = set(ids(found["Conditions"])) - set(conditions())
        assert unknown == set(), f"{name} names undefined conditions {unknown}"


def test_the_six_benchmarks_are_the_pinned_ones() -> None:
    pinned = table_first_column(PINS.read_text(encoding="utf-8").split("## Notes")[0])
    assert sorted(benchmarks()) == sorted(pinned)
    assert len(benchmarks()) == 6


def test_hypotheses_name_only_registered_benchmarks() -> None:
    for name, found in hypotheses().items():
        unknown = set(ids(found["Benchmarks"])) - set(benchmarks())
        assert unknown == set(), f"{name} names unregistered benchmarks {unknown}"


def test_three_model_slots_and_three_seeds_are_declared() -> None:
    top = sections(prereg(), "##")
    assert len(table_first_column(top["Models"])) == 3
    seeds = re.findall(r"\b\d+\b", fields(top["Seeds"])["Seeds"])
    assert len(seeds) == 3


NO_HYPOTHESIS = "research/results/gv-"
"""A Govern measurement that serves no hypothesis is filed under this prefix (card GV46's row is
the first), and only when it is registered or proposed (`may_serve_no_hypothesis`)."""


def made_by(file: str) -> dict[str, Any]:
    """The config of a MANIFEST row."""
    return dict(json.loads((REPO / manifest_configs()[file]).read_text(encoding="utf-8")))


def test_every_manifest_result_maps_to_exactly_one_hypothesis() -> None:
    globs = {name: ids(found["Results"]) for name, found in hypotheses().items()}
    files = [
        cells[0].strip()
        for line in MANIFEST.read_text(encoding="utf-8").splitlines()
        if (cells := line.strip().strip("|").split("|"))
        and cells[0].strip().startswith("research/")
    ]
    for file in files:
        owners = [h for h, patterns in globs.items() if any(fnmatch(file, p) for p in patterns)]
        if owners == [] and may_serve_no_hypothesis(file, made_by(file)):
            continue
        assert len(owners) == 1, f"{file} maps to {owners or 'no hypothesis'}"


def test_results_globs_do_not_overlap() -> None:
    globs = [p for found in hypotheses().values() for p in ids(found["Results"])]
    stems = [g.split("*")[0] for g in globs]
    for i, a in enumerate(stems):
        for b in stems[i + 1 :]:
            assert not (a.startswith(b) or b.startswith(a)), f"{a} and {b} overlap"


def latest_version() -> str:
    rows = table_first_column(sections(prereg(), "##")["Versions"])
    return rows[-1]


def test_models_are_concrete_from_v1() -> None:
    """Placeholders are allowed only in v0.x; the deposited v1 names every model."""
    if latest_version().startswith("v0"):
        return
    models = sections(prereg(), "##")["Models"]
    assert "to be fixed" not in models, f"{latest_version()} still has placeholder models"


# Card PC13: the evaluation plan's experiments, registered before the `prereg-interim` tag
# (docs/research/evaluation-plan.md; ADR 0073, decision 25).

EXPERIMENTS = "The evaluation plan's experiments (card PC13)"
COMMON = "What holds for every experiment, and for H1, H2 and H4"
RECOUNT = "Cost, recounted"
BENCHMARK = "The team-memory benchmark (card GV45; proposal P8, registered)"
ARM_FIELDS = (
    "Table",
    "Design",
    "Sizes",
    "Baselines",
    "Outcome",
    "Analysis",
    "Decides",
    "Seeds",
    "Interim",
    "Cost",
    "Harness",
    "Seen",
)
# The tables and figures of docs/research/evaluation-plan.md, section 3, that need a
# registered experiment of their own.
REGISTERED_TABLES = {"T2", "T3", "F2", "T5", "T6", "T9", "F5", "T10", "T11", "T17"}
# The one place the registration itself kept for a later text: "are written into this paragraph by
# the PR that follows the audit". Card PC21 wrote them there; put back, the base's line must stand.
AUDIT_PLACE = (
    "**[label audit not yet done: its disagreement rates and kappas per benchmark, and any "
    "rejected items, are written into this paragraph by the PR that follows the audit.]**"
)
AUDIT_FIGURES = re.compile(r"\*\*\[label audit closed on 2027-01-02 \(card PC21\), [^\]]*\]\*\*")
DOLLARS = re.compile(r"([\d,]+\.\d{2}) to ([\d,]+\.\d{2}) billed dollars")
ARMS_COST = REPO / "research" / "results" / "h1-arms-cost.json"
BASELINE = Path(__file__).resolve().parent / "prereg_before_pc13.json"
PROPOSED = "## Proposed amendments, not yet registered"


def experiment_sections() -> dict[str, str]:
    return sections(sections(prereg(), "##")[EXPERIMENTS], "###")


def experiments() -> dict[str, dict[str, str]]:
    return {
        name.split(".")[0]: fields(body)
        for name, body in experiment_sections().items()
        if re.match(r"E\d+\. ", name)
    }


def arms_cost() -> dict[str, Any]:
    return dict(json.loads(ARMS_COST.read_text(encoding="utf-8")))


def money(value: float) -> str:
    return f"{value:,.2f}"


def test_the_experiments_are_a_registered_section_before_the_hypotheses() -> None:
    names = list(sections(prereg(), "##"))
    assert EXPERIMENTS in names
    assert names.index(EXPERIMENTS) < names.index("Hypotheses")
    assert names.index(EXPERIMENTS) < names.index(PROPOSED.removeprefix("## "))


def test_each_registered_experiment_names_every_field() -> None:
    found = experiments()
    assert sorted(found, key=lambda e: int(e[1:])) == [f"E{n}" for n in range(1, 10)]
    for name, body in found.items():
        missing = [f for f in ARM_FIELDS if not body.get(f)]
        assert missing == [], f"{name} is missing {missing}"


def test_the_registered_experiments_fill_the_evaluation_plans_tables() -> None:
    plan = (REPO / "docs" / "research" / "evaluation-plan.md").read_text(encoding="utf-8")
    first_cells = re.findall(r"^\| ([TF]\d+(?:, [TF]\d+)*) \|", plan, flags=re.M)
    plan_tables = {t for cell in first_cells for t in cell.split(", ")}
    filled: set[str] = set()
    for name, body in experiments().items():
        tables = set(re.findall(r"\b[TF]\d+\b", body["Table"]))
        assert tables, f"{name} names no table"
        assert tables <= plan_tables, f"{name} names {tables - plan_tables}"
        filled |= tables
    assert filled >= REGISTERED_TABLES, REGISTERED_TABLES - filled


def test_every_registered_experiment_is_estimation_only() -> None:
    for name, body in experiments().items():
        assert body["Decides"].startswith("Nothing"), name


def test_the_holm_family_names_h1_h2_and_h4_only() -> None:
    from analysis.holm import THESIS_FAMILY

    common = fields(experiment_sections()[COMMON])
    family = common["Holm family"]
    named = re.findall(r"\bH\d\b", family.split(";")[0])
    assert named == ["H1", "H2", "H4"]
    assert tuple(named) == THESIS_FAMILY
    assert "p = 1" in family


def test_the_degenerate_cluster_guard_is_the_codes() -> None:
    from analysis.cluster import MIN_EFFECTIVE_CLUSTERS

    common = fields(experiment_sections()[COMMON])
    assert f"{MIN_EFFECTIVE_CLUSTERS} effective clusters" in common["Degenerate clusters"]
    assert "cluster bootstrap" in common["Intervals"]


def test_every_registered_cost_is_the_recounts() -> None:
    result = arms_cost()
    for name, body in experiments().items():
        found = DOLLARS.search(body["Cost"])
        assert found, f"{name}'s cost names no dollars"
        cost = result["arms"][name]["cost"]
        assert found.groups() == (money(cost["low"]), money(cost["high"])), name
    recount = experiment_sections()[RECOUNT]
    for key in ("arms_total", "design_total", "total"):
        low, high = money(result[key]["low"]), money(result[key]["high"])
        assert f"{low} to {high} billed dollars" in recount, key
    assert result["total"]["high"] <= result["ceiling_usd"] == 150
    assert result["cut"]["applies"] is False


def test_the_registered_text_before_card_pc13_is_amended_only_by_appending() -> None:
    """Every registered line of the base still begins a line: amended by appending, never edited,
    but for the audit's figures, which took the place the base kept for them."""
    baseline = json.loads(BASELINE.read_text(encoding="utf-8"))
    text, filled = AUDIT_FIGURES.subn(lambda _: AUDIT_PLACE, prereg())
    assert filled == 1 and AUDIT_PLACE not in prereg()
    current = text.splitlines()
    for length, digest in baseline["lines"]:
        assert any(
            len(line) >= length
            and hashlib.sha256(line[:length].encode("utf-8")).hexdigest() == digest
            for line in current
        ), f"a registered line of {baseline['base']} ({length} characters) was edited or removed"


def test_proposal_p8_is_registered_and_p7_stays_a_proposal() -> None:
    assert BENCHMARK in experiment_sections()
    proposed = prereg().split(PROPOSED, 1)[1].split("\n## ", 1)[0]
    assert "#### P7. " in proposed
    p8 = proposed.split("#### P8. ", 1)[1].split("\n#", 1)[0]
    assert "registered" in p8 and "card PC13" in p8
    # The proposal's paragraph stands as it was merged; its registration follows it.
    baseline = json.loads(BASELINE.read_text(encoding="utf-8"))
    length, digest = baseline["p8"]
    assert any(
        len(line) == length and hashlib.sha256(line.encode("utf-8")).hexdigest() == digest
        for line in p8.split("\n")
    ), "proposal P8's merged paragraph was edited"
    register = json.loads(
        (REPO / "research" / "configs" / "results-register.json").read_text(encoding="utf-8")
    )
    bench = next(
        r for r in register["results"] if r["file"] == "research/results/h1-team-memory-bench.json"
    )
    assert bench["prereg"] == f"### {BENCHMARK}"


def test_the_label_audit_is_worded_as_it_was_made() -> None:
    audit = sections(prereg(), "##")["Benchmarks"]
    assert (
        "one member's labels and key answers were proposed by a model reader and confirmed "
        "by that member, who states that both were reviewed" in audit
    )
    assert "audited by a model reader whose proposals one member confirmed" in audit
    assert "17 January 2027" in audit
    assert "never called a blind reading" in audit


LEAD_2027_01_02 = (
    "we're skipping the freeze and i want you to finish this next round fast so we can go ahead "
    "and finish the main roadmap in the round after ... the audit is done and i approve all your "
    "labels as is so mark it done and take your labels as registered."
)


def test_the_audits_figures_say_what_the_audit_was_and_claim_no_agreement() -> None:
    """Card PC21: one model-proposed sheet, which one member confirmed, and nobody else's."""
    found = AUDIT_FIGURES.search(prereg())
    assert found
    figures = found[0]
    assert "audited by a model reader whose proposals one member confirmed" in figures
    for stated in (
        "12 of 50 checkpoints (0.240)",
        "6 of 50",
        "10 of 38 cases (0.263)",
        "no rate and no kappa between members",
        "no item is rejected on either benchmark",
        "neither stop is decided",
    ):
        assert stated in figures, stated
    audit = sections(prereg(), "##")["Benchmarks"]
    assert "These are not two people agreeing, nor a blind or independent reading" in audit
    assert "still scored on the benchmarks' own labels and keys" in audit
    assert (
        "The audits of LongMemEval and tau2-bench before their runs are not closed by it" in audit
    )


def test_the_team_memory_audit_is_not_called_reviewed_item_by_item() -> None:
    body = experiment_sections()[BENCHMARK]
    found = body.split("Its audit, closed on 2027-01-02 (card PC21).", 1)[1].split("\n\n", 1)[0]
    assert "approved them as they stand, with no item-by-item review stated" in found
    assert "was not done by any person" in found
    assert "165 of 192 facts and 53 of 73 clearance cells" in found
    assert "no label, cell, probe or registered figure changes because of it" in found


def test_the_interim_freeze_is_dropped_and_prereg_v1_stands() -> None:
    head = prereg().split("\n## Question", 1)[0]
    assert LEAD_2027_01_02 in head
    interim = head.split("**Before the `prereg-interim` tag**", 1)[1].split("\n\n", 1)[0]
    dropped = interim.split("**Dropped on 2027-01-02 (card PC21).**", 1)[1]
    assert "cannot be shown to have been fixed in advance by a tag" in dropped
    assert "interim and exploratory" in dropped
    assert "Interim items are still reported apart" in dropped
    assert "make analysis-freeze NAME=prereg-v1" in dropped
    assert "touches neither `prereg-v1` nor its deposit" in dropped
    assert "is still a deviation, logged with its reason" in dropped
    assert "records that code's sha256 in its log entry before its own first paid call" in dropped
    assert "carries no registered decision" in dropped
    from analysis.freeze import MILESTONE_NAME

    assert MILESTONE_NAME.fullmatch("prereg-v1") and MILESTONE_NAME.fullmatch("prereg-v2")


def test_the_latest_version_rows_are_in_order() -> None:
    """Card PC13's row stands, card PC20's corrections follow it, then card PC21's four rows."""
    rows = [r for r in sections(prereg(), "##")["Versions"].splitlines() if r.startswith("|")]
    assert "card PC13" in rows[-6]
    assert "card PC20" in rows[-5] and "2026-12-24" in rows[-5]
    assert "card PC21" in rows[-4] and LEAD_2027_01_02 in rows[-4]
    for row in rows[-3:]:
        assert "card PC21" in row and APPROVED in row and ASKED in row


def test_card_pc18_merges_before_the_prereg_interim_tag() -> None:
    """The analysis code whose hash the tag records holds the registered analysis."""
    head = prereg().split("\n## Question", 1)[0]
    interim = head.split("**Before the `prereg-interim` tag**", 1)[1].split("\n\n", 1)[0]
    assert "card PC18" in interim and "merged" in interim


# Card PC20 (2026-12-24): the registration corrected before the `prereg-interim` tag, approved by
# the lead that day. The registered words are held to what the analysis code computes.

LEAD_APPROVAL = (
    "i approve all pre registration changes, run all the cards needed for gate C and use any "
    "spare agent slots for more code cards that can be done, report back when all 8 are done and "
    "tell me what's next afterwards"
)
NUMBERS = {"three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8}


def hypothesis_section(name: str) -> str:
    top = sections(prereg(), "##")["Hypotheses"]
    return next(body for title, body in sections(top, "###").items() if title.startswith(name))


def smallest_m_that_can_reject(level: str) -> int:
    from analysis.registered import levels, randomisation_limit

    return next(
        m
        for m in range(1, 17)
        if level not in randomisation_limit(m, levels(0.05))["could_not_reject"]
    )


def test_h1s_episode_counts_are_the_codes_arithmetic() -> None:
    """2 to the minus 5 (0.03125) exceeds alpha over two (0.025): six episodes, not five."""
    h1 = hypothesis_section("H1")
    over_three = re.search(r"at alpha over three only with at least (\w+) such episodes", h1)
    over_two = re.search(r"at alpha over two only with at least (\w+)", h1)
    assert over_three and over_two
    assert NUMBERS[over_three[1]] == smallest_m_that_can_reject("alpha over three") == 6
    assert NUMBERS[over_two[1]] == smallest_m_that_can_reject("alpha over two") == 6
    assert "alpha over two only with at least five" not in h1
    assert "corrected on 2026-12-24 by card PC20" in h1


def test_h2s_episode_count_is_the_codes_arithmetic() -> None:
    h2 = hypothesis_section("H2")
    fewer = re.search(
        r"with fewer than (\w+) such episodes H2 cannot be supported at alpha over two", h2
    )
    assert fewer
    assert NUMBERS[fewer[1]] == smallest_m_that_can_reject("alpha over two") == 6
    assert "corrected on 2026-12-24 by card PC20" in h2


def test_what_the_interim_tags_hash_covers_is_stated_once() -> None:
    """Every file `make analysis-hash` lists: no sentence narrows it to `research/analysis/`."""
    head = prereg().split("\n## Question", 1)[0]
    interim = head.split("**Before the `prereg-interim` tag**", 1)[1].split("\n\n", 1)[0]
    assert "covers `research/analysis/` (the common statistics" not in interim
    covers = interim.split("the hash taken at the `prereg-interim` tag covers", 1)[1]
    assert covers.lstrip().startswith("every file `make analysis-hash` lists")
    from analysis.freeze import CLASSES

    # Each class of card PC18's manifest is named where the coverage is stated.
    words = {
        "analysis": "`research/analysis/`",
        "script": "thesis table scripts",
        "helper": "research modules",
        "converter": "converter",
        "config": "thesis table configs",
        "input": "input",
    }
    assert set(words) == set(CLASSES)
    stated = covers.split(";", 1)[0]
    for name in CLASSES:
        assert words[name] in stated, f"the manifest's class {name} is not named"
    assert "corrected on 2026-12-24 by card PC20" in interim


def test_the_no_verdict_rule_is_registered_in_h2() -> None:
    """Card PC18's finding 7, registered with the lead's approval of 2026-12-24."""
    h2 = hypothesis_section("H2")
    rule = h2.split("**Card PC20's correction of 2026-12-24 to H2.**", 1)[1].split("\n\n", 1)[0]
    assert LEAD_APPROVAL in rule
    assert "gave no completeness verdict" in rule
    assert "leaves U" in rule and "stays in the answer rate" in rule
    assert "refused" in rule and "capped" in rule and "leaves both" in rule
    from analysis.h2 import REGISTERED, UNREGISTERED

    field = "co_primary.over_refusal.exclusions"
    assert field not in {c["field"] for c in UNREGISTERED}
    entry = next(c for c in REGISTERED if c["field"] == field)
    assert entry["quote"] in rule


# Card GV29 (2026-12-24): the Govern measurements card PC13 did not register, written as proposals
# under "Proposed amendments, not yet registered" with the lead's approval of that day. Nothing is
# registered by them; the registered text's bytes are pinned, and every Govern result the record
# cites is named in a registered section or a proposal.

CLAIMS = REPO / "research" / "configs" / "claims.json"
CONFIGS = REPO / "research" / "configs"
GV29_SECTION = "### Written by card GV29: the Govern measurements card PC13 leaves"
PC21_SECTION = "### Written by card PC21: the speed of everything Engram does"
# A Govern card: the Govern plan's GV cards and the pre-registration cards from PC11 on.
GOVERN_CARD = re.compile(r"\b(?:GV\d+|PC1[1-9]|PC2\d)\b")
PROPOSAL_FIELDS = (
    "Question",
    "Serves",
    "Data",
    "Conditions",
    "Metric",
    "Interval",
    "Sample",
    "Seeds",
    "Cost",
    "Against the claim",
    "Seen",
    "Holm",
)
# The sha256 of the pre-registration's text outside "Proposed amendments, not yet registered" (its
# head through the last registered section, then "## Versions" to the end), and of that section's
# body less card GV29's subsection, the first as card PC21 left it (2027-01-02: the audits closed
# and the interim tag dropped, by appended amendments, the audit's figures in their own place, one
# paragraph on the team-memory benchmark's audit and a Versions row; no hypothesis, test, threshold
# or number moved; and, on the lead's word of the same day, the sentence on what holds by
# construction on clearance probes, with three Versions rows), the second as card PC20 left it, less
# card PC21's own subsection (proposal P13) too (post-dogfood f7c7fe95f; read with
# universal newlines, so a checkout's line endings do not move it). A registration or a correction
# is an amendment: its own pull request moves these pins and says why.
REGISTERED_SHA256 = "779e230e84313f649892ec50c6e60eb834e36ed20506e40f2994b766bbaa5322"
PROPOSED_BEFORE_GV29_SHA256 = "fc36233c0c12e7fc42c7f5d8c72e3a89bafe4b601b3120800299074a86f0de76"
# Proposals P10 to P12 as card GV29 merged them (7a7a01985): card PC21 edited P9 alone.
P10_TO_P12_SHA256 = "0a59bd91dc4a4f5f75854ce1b41843ae973ae8edc0f85cc20f2302c38b3494ad"
WORDS = {3: "three", 4: "four", 5: "five", 10: "ten"}


def split_prereg() -> tuple[str, str, str]:
    """The text before the proposed section, the section's body, and "## Versions" onwards."""
    head, rest = prereg().split(PROPOSED + "\n", 1)
    body, tail = rest.split("\n## ", 1)
    return head, body, "## " + tail


def without_later_sections(body: str) -> str:
    """The proposed section's body with card GV29's and card PC21's subsections taken out."""
    for section in (GV29_SECTION, PC21_SECTION):
        if section in body:
            before, after = body.split(section, 1)
            following = after.split("\n### ", 1)
            body = before + ("### " + following[1] if len(following) == 2 else "")
    return body


def gv29_section() -> str:
    _, body, _ = split_prereg()
    assert GV29_SECTION in body, "card GV29's subsection is not under the proposed section"
    return body.split(GV29_SECTION, 1)[1].split("\n### ", 1)[0]


def gv29_proposals() -> dict[str, tuple[str, dict[str, str]]]:
    """Each of card GV29's proposals by number: its heading and its fields."""
    return {
        name.split(".")[0]: (name, fields(text))
        for name, text in sections(gv29_section(), "####").items()
    }


def proposal_bodies(body: str) -> list[str]:
    """Every proposal entry under the proposed section, heading and text."""
    return [
        f"{name}\n{text}"
        for name, text in sections(body, "####").items()
        if re.match(r"P\d+\. ", name)
    ]


def config(name: str) -> dict[str, Any]:
    return dict(json.loads((CONFIGS / name).read_text(encoding="utf-8")))


def num(value: float) -> str:
    return f"{value:,}"


def manifest_configs() -> dict[str, str]:
    """Each MANIFEST results file with the config that makes it."""
    rows: dict[str, str] = {}
    for line in MANIFEST.read_text(encoding="utf-8").splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) > 1 and cells[0].startswith("research/results/"):
            rows[cells[0]] = cells[1]
    return rows


def govern_results_in_claims() -> list[str]:
    """Results files the claims ledger cites whose config or evidence names a Govern card."""
    claims = json.loads(CLAIMS.read_text(encoding="utf-8"))
    configs = manifest_configs()
    found: set[str] = set()
    for entry in claims["evidence"].values():
        for path in entry.get("paths", []):
            if not path.startswith("research/results/"):
                continue
            made_by = configs.get(path)
            text = json.dumps(entry)
            if made_by:
                text += (REPO / made_by).read_text(encoding="utf-8")
            if GOVERN_CARD.search(text):
                found.add(path)
    return sorted(found)


def test_card_gv29s_proposals_sit_under_the_proposed_section() -> None:
    head, body, tail = split_prereg()
    assert prereg().count(GV29_SECTION) == 1
    assert GV29_SECTION in body and GV29_SECTION not in head + tail
    # Numbered after the last proposal before them, consecutively.
    before = [int(n) for n in re.findall(r"^#### P(\d+)\. ", body.split(GV29_SECTION)[0], re.M)]
    numbers = [int(n[1:]) for n in gv29_proposals()]
    assert numbers == list(range(max(before) + 1, max(before) + 1 + len(numbers)))
    assert len(numbers) >= 4
    every = [int(n) for n in re.findall(r"^#### P(\d+)\. ", body, re.M)]
    assert len(every) == len(set(every)), "a proposal number is used twice"


def test_each_gv29_proposal_names_every_field() -> None:
    for number, (heading, found) in gv29_proposals().items():
        missing = [f for f in PROPOSAL_FIELDS if not found.get(f)]
        assert missing == [], f"{number} is missing {missing}"
        assert heading.endswith("; not scheduled)"), heading
        assert GOVERN_CARD.search(heading), f"{number} names no Govern card"
        assert found["Holm"].startswith("adds nothing"), number
        assert "0.00 billed dollars" in found["Cost"], f"{number} is model-free, so 0.00"
        assert "no model call" in found["Cost"], number
        assert "fixed before any further run" in found["Seen"], number


def test_card_gv29_registers_nothing() -> None:
    section = gv29_section()
    assert "Nothing here is registered" in section
    assert LEAD_APPROVAL in section
    assert "Registered on" not in section
    rows = [r for r in sections(prereg(), "##")["Versions"].splitlines() if r.startswith("|")]
    assert "card GV29" not in rows[-1], "a proposal is not a version (the section's preamble)"


def test_the_registered_text_is_unchanged() -> None:
    head, body, tail = split_prereg()
    digest = hashlib.sha256((head + tail).encode("utf-8")).hexdigest()
    assert digest == REGISTERED_SHA256, "a registered section's bytes moved"
    earlier = hashlib.sha256(without_later_sections(body).encode("utf-8")).hexdigest()
    assert earlier == PROPOSED_BEFORE_GV29_SHA256, "an earlier proposal's bytes moved"
    p10_to_p12 = body.split("#### P10. ", 1)[1].split("\n### ", 1)[0]
    assert hashlib.sha256(p10_to_p12.encode("utf-8")).hexdigest() == P10_TO_P12_SHA256


# Card PC21, part 3: the three changes the lead approved on 2027-01-02 ("approve the prereg
# changes"), each dated and quoted where it stands.

APPROVED = "approve the prereg changes"
ASKED = (
    "Yes or no on three pre-registration changes: the line 274 wording, the line naming the speed "
    "results file, and the two P9 edits."
)
SPEED = "research/results/gv-speed.json"


def test_what_holds_by_construction_on_clearance_probes_is_the_committed_results() -> None:
    body = experiment_sections()[BENCHMARK]
    assert (
        "Enforcement's zero leak rate holds by construction on reach probes, and on clearance "
        "probes except where the asker is the fact's recorded owner. The plane admits owners to "
        "their own items whatever the purpose, and the benchmark counts 23 such probes of the test "
        "split's 375 as leaks. The registered labels and leak rate are unchanged; owner-asked "
        "probes are also reported apart. Amended after the model-free result was seen." in body
    )
    assert "on reach and clearance probes holds by construction" not in body
    assert APPROVED in body and ASKED in body
    result = json.loads((REPO / "research/results/gv-ablations.json").read_text(encoding="utf-8"))
    for arm in ("full-batched", "full-deadline"):
        clearance = result["answers"]["clearance"][arm]
        assert (clearance["pooled"]["count"], clearance["pooled"]["n"]) == (23, 375)
        assert clearance["leaks_where_the_asker_owns_the_fact"] == 23


def test_the_speed_proposal_names_one_file_and_registers_nothing() -> None:
    head, body, tail = split_prereg()
    assert PC21_SECTION in body and PC21_SECTION not in head + tail
    section = body.split(PC21_SECTION, 1)[1].split("\n### ", 1)[0]
    assert "Nothing here is registered" in section
    assert "The approval is for naming the speed results file here" in section
    assert "which the lead was not shown" in section
    assert APPROVED in section and ASKED in section
    found = {name: fields(text) for name, text in sections(section, "####").items()}
    assert [name.split(".")[0] for name in found] == ["P13"]
    p13 = next(iter(found.values()))
    assert [f for f in PROPOSAL_FIELDS if f != "Conditions" and not p13.get(f)] == []
    assert p13["Serves"].startswith("no hypothesis") and p13["Holm"].startswith("adds nothing")
    assert "0.00 billed dollars; no model call" in p13["Cost"]
    assert "A missed budget is reported as missed" in p13["Metric"]
    assert "28 December 2026" in p13["Seen"] and "30 December 2026" in p13["Seen"]
    assert set(re.findall(r"research/results/[\w.-]+", section)) == {SPEED}


def test_the_map_takes_the_speed_row_by_its_own_name_and_no_other() -> None:
    made_by = {"name": "speed", "card": "GV59", "hypothesis": "none"}
    assert may_serve_no_hypothesis(SPEED, made_by)
    for file in ("gv-speed-2", "gv-speed-before", "gv-speed-budget", "gv-gv-speed", "h1-speed"):
        assert not may_serve_no_hypothesis(f"research/results/{file}.json", made_by), file
    for name in ("speed-budget", "speed-2", "h1-table", None):
        assert not may_serve_no_hypothesis(SPEED, {**made_by, "name": name}), name


def test_p9_says_what_was_seen_and_what_the_harness_does_and_stays_a_proposal() -> None:
    heading, p9 = gv29_proposals()["P9"]
    assert heading.endswith("; not scheduled)")
    seen = p9["Seen"]
    assert "run whole on 27 December 2026 on a machine in use" in seen
    assert "its judged cell overloaded on both backends" in seen
    for path in re.findall(r"`(docs/log/[^`]+)`", seen):
        assert (REPO / path).exists(), path
    assert "No measured guard table exists" not in seen
    assert "finding its candidates by the plane's text index" in p9["Data"]
    # The two approved edits and no more: what the harness does today is card PC21's log finding.
    assert "--retrieval" not in p9["Data"] and "prefetch" not in p9["Data"]
    assert "which the orchestrating session adds here" in seen
    sha = hashlib.sha256((CONFIGS / "guard-workload.json").read_bytes()).hexdigest()
    assert sha in p9["Data"] and sha.startswith("19bd7aee")
    note = gv29_section().split("#### P9. ", 1)[1].split("\n#### ", 1)[0]
    assert APPROVED in note and ASKED in note
    assert "This stays a proposal, neither scheduled nor registered" in note


def harness_cards(harness: str) -> list[str]:
    """The cards an experiment's Harness field names as its builders: those before anything the
    builders come after or were amended by, a card named inside brackets left out ("card PC16,
    after cards GV2 and GV7" is card PC16's; "card GV14 (with cards GV7 and GV8)" card GV14's)."""
    builders = re.split(r";|, (?:after|as amended by)\b", re.sub(r"\([^)]*\)", "", harness))[0]
    return re.findall(r"\b[A-Z]+\d+\b", builders)


def is_registered_table(config: dict[str, Any]) -> bool:
    """Whether a results config makes a table the registration names: its `experiment` is a
    registered one, whose Table field names its `table` and whose Harness field names its `card`
    as a builder, not as a card the harness depends on.

    An experiment registers its tables and the cards that build them, not their files' names
    (card PC17's finding: E9 registers T11 and names card PC17, and no path).
    """
    experiment, table, card = (config.get(k) for k in ("experiment", "table", "card"))
    if not isinstance(experiment, str) or experiment not in experiments():
        return False
    if not isinstance(table, str) or re.fullmatch(r"T\d+", table) is None:
        return False
    if not isinstance(card, str) or re.fullmatch(r"[A-Z]+\d+", card) is None:
        return False
    found = experiments()[experiment]
    return table in re.findall(r"\bT\d+\b", found["Table"]) and card in harness_cards(
        found["Harness"]
    )


def test_a_registered_table_is_one_its_experiment_names_with_its_card() -> None:
    good = {"experiment": "E9", "table": "T11", "card": "PC17"}
    assert is_registered_table(good)
    assert is_registered_table({"experiment": "E4", "table": "T6", "card": "GV46"})
    for wrong in (
        {"experiment": "E8"},
        {"experiment": "E10"},
        {"experiment": None},
        {"table": "T5"},
        {"table": "T1"},
        {"table": ""},
        {"table": "the"},
        {"table": "T11, T12"},
        {"card": "PC16"},
        {"card": None},
        {"card": ""},
        # Words and pieces of the Harness field that are no card's id.
        {"card": "cards"},
        {"card": "and"},
        {"card": "PC"},
        {"card": "17"},
        {"card": "GV2, GV22"},
        {"card": "cards GV2"},
        {"card": "PC17 "},
        {"card": "PC17\n"},
    ):
        assert not is_registered_table(good | wrong), wrong


def test_a_card_a_harness_only_depends_on_registers_nothing() -> None:
    """Each experiment's builders, and the cards its Harness field names beside them."""
    found = {name: harness_cards(e["Harness"]) for name, e in experiments().items()}
    assert found == {
        "E1": ["PC14"],
        "E2": ["GV14"],
        "E3": ["PC15"],
        "E4": ["GV46"],
        "E5": ["PC16"],
        "E6": ["GV12"],
        "E7": ["GV47"],
        "E8": ["PC18"],
        "E9": ["GV2", "GV22", "GV8", "GV26", "GV18", "GV19", "PC17"],
    }
    for experiment, table, builder, beside in (
        ("E1", "T3", "PC14", ("PC6",)),
        ("E2", "T5", "GV14", ("GV7", "GV8", "GV10", "GV11")),
        ("E5", "T9", "PC16", ("GV2", "GV5", "GV7")),
    ):
        named = {"experiment": experiment, "table": table}
        assert is_registered_table(named | {"card": builder})
        for card in beside:
            assert card in experiments()[experiment]["Harness"]
            assert not is_registered_table(named | {"card": card}), (experiment, card)


def may_serve_no_hypothesis(file: str, made_by: dict[str, Any]) -> bool:
    """Whether a MANIFEST row may be owned by no hypothesis: a `gv-` file named as its config is,
    so one config makes one such file and no other config makes it, whose config makes a
    registered experiment's table, or whose path the registration or a proposal names."""
    head, body, _ = split_prereg()
    name = str(made_by.get("name")).removeprefix("gv-")
    return file == f"{NO_HYPOTHESIS}{name}.json" and (
        is_registered_table(made_by)
        or file in head
        or any(file in text for text in proposal_bodies(body))
    )


def test_a_govern_row_serves_no_hypothesis_only_when_it_is_registered_or_proposed() -> None:
    own = config("rls-baseline.json")
    file = "research/results/gv-rls-baseline.json"
    assert may_serve_no_hypothesis(file, own)
    # A proposal names this file, and its own config alone may make it.
    durability = "research/results/gv-durability.json"
    assert may_serve_no_hypothesis(durability, config("durability.json"))
    for other in ({}, own, config("h1-table.json"), config("guard-surfaces.json")):
        assert not may_serve_no_hypothesis(durability, other), other.get("name")
    # A second result of a registered config, under any other name.
    for second in ("gv-rls-baseline-second", "gv-second", "gv-gv-rls-baseline"):
        assert not may_serve_no_hypothesis(f"research/results/{second}.json", own), second
    # A hypothesis's own table under a second name: the prefix alone is no way out.
    second = "research/results/gv-h1-table-second.json"
    assert not may_serve_no_hypothesis(second, config("h1-table.json"))
    assert not may_serve_no_hypothesis("research/results/h1-rls-baseline.json", own)
    for wrong in (
        {"experiment": None},
        {"table": None},
        {"card": None},
        # Another experiment, table or card than the one entry that names all three.
        {"experiment": "E3"},
        {"experiment": "E2"},
        {"table": "T5"},
        {"card": "PC15"},
        # A card the harness only follows builds none of it (E5: "card PC16, after cards GV2 ...").
        {"experiment": "E5", "table": "T9", "card": "GV2"},
        # A card some Harness field names is no licence for whatever else that card makes.
        {"experiment": None, "table": None, "card": "GV2"},
        {"experiment": None, "table": None, "card": "PC18"},
    ):
        assert not may_serve_no_hypothesis(file, own | wrong), wrong


# Card GV30: the one cited result that names Govern cards and measures nothing. The compliance
# crosswalk (card R4) lists claims beside the tests that back them, and names those tests by
# their titles, which carry card ids ("(card GV10)"). It is no experiment to register.
LISTS_TESTS_ONLY = "research/results/h1-crosswalk.json"


def test_the_crosswalk_measures_nothing_so_it_needs_no_registration() -> None:
    made_by = json.loads((REPO / manifest_configs()[LISTS_TESTS_ONLY]).read_text(encoding="utf-8"))
    result = json.loads((REPO / LISTS_TESTS_ONLY).read_text(encoding="utf-8"))
    assert made_by["card"] == "R4" and result["hypothesis"] == "none"
    assert set(made_by) == {
        *("name", "card", "statement", "method", "sources", "obligations", "claims"),
    }
    # Every number it holds is a count of its own rows, and it holds them nowhere else.
    numbers = {k for k, v in result["summary"].items() if isinstance(v, int)}
    assert numbers == {"claims", "evidenced", "obligations", "test_files", "tests"}
    # Nor may it gain a block beside them: its keys are these, and no obligation holds a number.
    assert set(result) == {
        *("card", "claims", "hypothesis", "name", "obligations"),
        *("relation", "sources", "statement", "summary"),
    }
    for row in result["obligations"]:
        assert not [k for k, v in row.items() if isinstance(v, (int, float))], row["id"]

    def held(value: Any, path: str) -> set[str]:
        if isinstance(value, dict):
            return set().union(*(held(v, f"{path}.{k}") for k, v in value.items()), set())
        if isinstance(value, list):
            return set().union(*(held(v, f"{path}[]") for v in value), set())
        return {path} if isinstance(value, (int, float)) else set()

    assert held(result, "") == {f".summary.{n}" for n in numbers} | {".claims[].invariant"}


def test_every_govern_result_the_claims_cite_is_registered_or_proposed() -> None:
    head, body, _ = split_prereg()
    proposals = proposal_bodies(body)
    found = govern_results_in_claims()
    # Not vacuous: card GV2's and GV8's file, and card GV45's registered manifest, are among them.
    assert "research/results/h2-perf-budget.json" in found
    assert "research/results/h1-team-memory-bench.json" in found
    configs = manifest_configs()
    for path in found:
        if path == LISTS_TESTS_ONLY:
            continue  # its own test, above, holds it to measuring nothing
        config = json.loads((REPO / configs[path]).read_text(encoding="utf-8"))
        assert (
            path in head or any(path in text for text in proposals) or is_registered_table(config)
        ), f"{path} is cited by the claims ledger and neither registered nor proposed"


def test_every_govern_config_that_writes_a_result_is_registered_or_proposed() -> None:
    """A Govern card's results config is a registered experiment's harness, or a proposal's card."""
    head, body, _ = split_prereg()
    harnesses = [found["Harness"] for found in experiments().values()]
    headings = list(experiment_sections())
    proposed = [name for name in sections(body, "####") if re.match(r"P\d+\. ", name)]
    configs = manifest_configs()
    checked = []
    for path in sorted(CONFIGS.glob("*.json")):
        text = path.read_text(encoding="utf-8")
        try:
            data = json.loads(text)
        except ValueError:
            continue
        card = data.get("card") if isinstance(data, dict) else None
        if not (isinstance(card, str) and GOVERN_CARD.fullmatch(card)):
            continue
        if "research/results/" not in text:
            continue
        own = [f for f, c in configs.items() if c == f"research/configs/{path.name}"]
        named = re.compile(rf"\b{re.escape(card)}\b")
        covered = (
            any(f in head for f in own)
            or any(named.search(h) for h in harnesses + headings)
            or any(named.search(p) for p in proposed)
        )
        assert covered, f"{path.name} (card {card}) writes a result no entry names"
        checked.append(card)
    assert {"GV6", "GV23", "GV47", "PC15"} <= set(checked), checked


def test_card_gv29s_numbers_are_read_from_their_configs() -> None:
    proposals = {n: f"{h}\n" + "\n".join(f.values()) for n, (h, f) in gv29_proposals().items()}
    latency = next(t for t in proposals.values() if "(cards GV2 and X15" in t)
    level = config("guard-workload.json")["service_level"]
    guard = config("perf-budget.json")["guard"]
    protocol = guard["protocol"]
    for stated in (
        f"{level['p99_ms']} ms",
        f"{level['p50_ms']} ms",
        f"{num(level['items'])} items",
        f"{num(level['history'])} read events",
        f"{level['guards_per_second']} guards a second",
        f"{WORDS[protocol['runs']]} runs of {num(protocol['samples_per_run'])} guards",
        f"{num(protocol['min_samples'])} samples",
        f"{num(protocol['bootstrap']['resamples'])} resamples",
        str(protocol["bootstrap"]["seed"]),
        "research/results/h2-perf-budget.json",
        str(guard["workload"]["sha256"]),
    ):
        assert stated in latency, f"the latency proposal does not state {stated}"
    parity_text = next(t for t in proposals.values() if "(card GV8" in t)
    parity = guard["parity"]
    runs = re.search(
        r"ENGRAM_TIMING_PARITY_RUNS \?\? (\d+)",
        (REPO / "packages/core/test/property/timing-parity.test.ts").read_text(encoding="utf-8"),
    )
    assert runs
    for stated in (
        f"{num(parity['size'])} items",
        " and ".join(num(h) for h in parity["hidden"]) + " hidden items",
        f"{parity['calls']} guards",
        f"band of {parity['band']}",
        f"{runs[1]} generated cases",
    ):
        assert stated in parity_text, f"the parity proposal does not state {stated}"
    durable_text = next(t for t in proposals.values() if "(card GV6" in t)
    durable = config("durability.json")
    for stated in (
        f"{num(durable['floors']['samples'])} guards",
        f"{WORDS[durable['floors']['runs']]} runs",
        f"{num(durable['bootstrap']['resamples'])} resamples",
        f"seed {durable['bootstrap']['seed']}",
        "research/results/gv-durability.json",
    ):
        assert stated in durable_text, f"the durability proposal does not state {stated}"
    surfaces_text = next(t for t in proposals.values() if "(card GV23" in t)
    surfaces = config("guard-surfaces.json")
    for stated in (
        f"{surfaces['warm_calls']} warm guards",
        f"seed {surfaces['seed']}",
        f"{WORDS[len(surfaces['surfaces'])]} surfaces",
        str(surfaces["result"]),
    ):
        assert stated in surfaces_text, f"the surfaces proposal does not state {stated}"


def test_card_gv29s_preamble_names_its_exception_to_the_seeds_rule() -> None:
    """The section's Seeds rule runs a model-free arm once on one seed; P9, P10 and P11 do not.

    The section's rules hold for an entry "unless its entry says otherwise", so the exception is
    stated where the rules are said to hold, with the runs each config fixes (review of card GV29).
    """
    preamble = gv29_section().split("\n#### ", 1)[0]
    assert "The section's rules above hold for each." not in preamble, "the Seeds rule is broken"
    protocol = config("perf-budget.json")["guard"]["protocol"]
    durable = config("durability.json")
    for stated in (
        "except the Seeds rule's single run",
        f"P9 {WORDS[protocol['runs']]} a judged cell and {WORDS[protocol['sweep']['runs']]}"
        " a sweep rate",
        f"P11 at least {WORDS[durable['floors']['runs']]}",
        "P11 a bootstrap seed of its own",
        "P10's properties fast-check seeds derived from each test's name",
    ):
        assert stated in preamble, f"card GV29's preamble does not state {stated}"


def test_card_gv29s_verdicts_say_what_decides_nothing() -> None:
    """P9 names its not judged outcome; P11's unpaired interval comparison is descriptive."""
    proposals = {h: f for h, f in (v for v in gv29_proposals().values())}
    latency = next(f for h, f in proposals.items() if "(cards GV2 and X15" in h)
    assert "not judged" in latency["Against the claim"]
    durable = next(f for h, f in proposals.items() if "(card GV6" in h)
    assert "descriptive and decides nothing" in durable["Against the claim"]


def test_card_gv29s_paths_exist_or_are_a_named_future_result() -> None:
    """Every path a proposal names exists, or is a results file its card or config names."""
    named = "".join(
        p.read_text(encoding="utf-8")
        for p in list(CONFIGS.glob("*.json")) + list((REPO / "docs" / "tasks").glob("GV*.md"))
    )
    for number, (heading, found) in gv29_proposals().items():
        text = heading + "\n" + "\n".join(found.values())
        for path in re.findall(r"`((?:research|packages|docs|fixtures)/[^`\s]+)`", text):
            if (REPO / path).exists():
                continue
            assert path.startswith("research/results/") and path in named, (
                f"{number} names {path}, which neither exists nor is a card's named result"
            )
