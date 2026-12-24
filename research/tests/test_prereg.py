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
    """Every registered line of the base still begins a line: amended by appending, never edited."""
    baseline = json.loads(BASELINE.read_text(encoding="utf-8"))
    current = prereg().splitlines()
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


def test_the_latest_version_rows_are_card_pc13s_then_card_pc20s() -> None:
    """Card PC13's row stands; card PC20's corrections of 2026-12-24 follow it."""
    rows = [r for r in sections(prereg(), "##")["Versions"].splitlines() if r.startswith("|")]
    assert "card PC13" in rows[-2]
    assert "card PC20" in rows[-1] and "2026-12-24" in rows[-1]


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
