# LD3 The open items closed by the orchestrating session under the lead's instruction of 2026-12-03

Status: done, merged in #225 (`0fd9d736`, 2026-12-03); built on branch a4-ld3. Paths: `docs/tasks/lead-decisions.md` (section "Closed by the orchestrating session under the lead's instruction of 2026-12-03"), `docs/roadmap.md` ("Where things stand, 2026-12-03", "What is left", the gates, the kill list), `docs/tasks/H5P.md` (its verdict column), `docs/research/preregistration.md`, `docs/dogfood.md`, `docs/conventions/deposit.md`, `research/scripts/fetch_cassettes.py`, `research/configs/pilot-design.json`, `research/configs/crosswalk.json`, `docs/log/2026-12-03-ld3-*`.

From the lead's instruction of 2026-12-03, quoted exactly: "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me". Every decision below is the orchestrating session's, taken under that instruction; none is the lead's own answer. Lane: research and product. Week: W9. Effort: S, documents and two reruns of support rows. Read AGENTS.md, `docs/tasks/lead-decisions.md` (its last sections and row format), `docs/roadmap.md` ("Where things stand", "What is left", Risk triggers and the kill list), card H5P, ADR 0054, `docs/tasks/poc-plan.md`, `research/results/h1-pilot-design.json`, `docs/conventions/deposit.md`, the crosswalk (`research/configs/crosswalk.json`, claim C50), `docs/dogfood.md` and the literature review's tau2-bench and Agent Workflow Memory notes before starting.

Goal: Every item the record still leaves to the lead is decided and recorded, the edits each decision implies are made, and the roadmap's "Where things stand" says, as of 2026-12-03, what is done, what is decided and what only people can do.

Why: The record holds items that wait on the lead with no date: card H5P's twenty-two values, the declaration of Gate B, the kill list's rewrite (item 26), card B9's scope, the twin and Knowledge profiles' values and E9.5's go, the deposit's licence statement for Zenodo's metadata, and others. The lead's instruction of 2026-12-03 hands them to the orchestrating session.

Steps:

1. A new section of `docs/tasks/lead-decisions.md`, "Closed by the orchestrating session under the lead's instruction of 2026-12-03", one row per decision, and a list of what only people can do; one `decision` entry per decision.
2. Decision 1, H5P: each of the twenty-two values reviewed against ADR 0054, the pilot design, tau2-bench at its pin and the literature review, with a verdict (accepted, or changed with the reason) in a table in the decision entry and in `docs/tasks/H5P.md`; a changed value updated in every file that carries it; the pilot design's statement of what H5's pilot is conditional on updated, and its MANIFEST row regenerated with a measurement entry.
3. Decision 2: Gate A's declaration of 2026-10-29 confirmed and Gate B declared passed with exceptions (a) and (c), each a `milestone` entry; the roadmap's gate text updated.
4. Decision 3: the kill list's rewrite (item 26) accepted as drafted, items already done marked done, the roadmap's kill list rewritten.
5. Decision 4: card B9 withdrawn from this thesis; its card, the roadmap row and the pin's note say so; the pin stays.
6. Decision 5: the deposit statement corrected for Zenodo's metadata licence (CC0, Zenodo's General Policies, https://about.zenodo.org/policies): `THIRD_PARTY_STATEMENT` in `research/scripts/fetch_cassettes.py`, its test, `docs/conventions/deposit.md` and the DEPOSIT row's reading in lead-decisions.
7. Decision 6: crosswalk claim C50 names cards E9.17 and E9.5; the crosswalk row rerun alone, with its measurement entry, MANIFEST row, results register, results page and claims ledger.
8. Decision 7: the twin profile's values accepted and E9.5's go given, written into `docs/dogfood.md` and card E9.5; the Knowledge profile's values accepted (their table is card E9.17's, #223), written into `docs/dogfood.md` too.
9. Decisions 8 and 10: rows only (card E9.17, merged in #223, wrote decision 8 into ADR 0026 and `docs/dogfood.md`; card E8.10's branch closes decision 10's backlog row).
10. Decision 9: a backlog row for the twin report's landing checks, with its trigger. Decisions 11 and 12: rows, the pre-tag text naming who tags and whose login deposits.
11. A `milestone` entry for `make clean-temp`'s run and the deletion of the two `engram-runner-letta-*` folders; the backlog row on those folders closed.
12. The roadmap's "Where things stand" rewritten as of 2026-12-03, and its "What is left" statuses updated.

Files: docs/tasks/LD3.md (new), docs/tasks/lead-decisions.md, docs/tasks/H5P.md, docs/tasks/PC9.md, docs/tasks/R1.md, docs/tasks/prereg-v1-plan.md (dated notes), docs/decisions/0023-preregistration-in-repo.md (a dated amendment), docs/tasks/B9.md, docs/tasks/E9.5.md, docs/tasks/backlog.md, docs/research/preregistration.md (the H5P subsection, H5's pilot paragraph, the pre-tag text on who tags, a Versions row), docs/roadmap.md, docs/dogfood.md, docs/conventions/deposit.md, packages/bench/PINS.md (B9's note only), research/scripts/fetch_cassettes.py (the statement constant), research/tests/test_fetch_cassettes.py, research/configs/pilot-design.json (H5's `conditional_on`), research/configs/crosswalk.json (C50's gap), research/configs/results-register.json, research/configs/claims.json, research/results/h1-pilot-design.json, research/results/h1-crosswalk.json, docs/compliance/README.md (the crosswalk's table), research/results/MANIFEST.md, docs/research/results.md, docs/research/claims.md, docs/research/results.html, docs/log/

Depends on: PC1 (merged, #202), DEPOSIT (merged, #209). Decision 8 was carried out by card E9.17 (#223), decision 10 by card E8.10, in review.

Decision: each of the twelve decisions is the orchestrating session's under the instruction quoted above; how H5P's values are judged and which change; whether H5P's approval moves its text into H5's registered fields.

Acceptance: `make lint-docs`, `uv run pytest research/tests`, `make results-register CHECK=1`, `make claims-ledger CHECK=1`, and the two rerun rows (`h1-pilot-design`, `h1-crosswalk`) reproducing their new MANIFEST sha256.

Must not move: any registered value of the confirmatory design; any MANIFEST row other than `h1-pilot-design` and `h1-crosswalk`; any fixture or cassette; any pilot's drawn items, sizes, costs or caps.

Out of scope: the tag itself (made on the commit holding this card once pre-tag condition 1 is recorded); the label audits, the Zenodo deposit, the API key and the dogfood runs, which only people can do; ADR 0026's clarification and the diff view's rule (cards E9.17 and E8.10).
