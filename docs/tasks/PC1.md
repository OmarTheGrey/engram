# PC1 The pre-registration restated: a systems thesis with pilots, and the new dates

Status: done, merged in #202 (`bee60a28`, 2026-12-01); built on branch a3-pc1, reviewed and verified (review fix pass and verification of 2026-12-01); the `prereg-v1` tag is still to come. Paths: docs/research/preregistration.md, docs/research/prereg-v1-decisions.md, docs/roadmap.md, docs/tasks/prereg-v1-plan.md (section 8, the pilots' runbook), docs/tasks/H5P.md (rows 14, 15 and 22: the simulator and the retail judge on terra; the corrected hash prefixes), docs/tasks/lead-decisions.md (two answers relayed by the orchestrating session), research/configs/results-register.json, docs/research/results.md, docs/research/results.html, docs/research/claims.md, research/thesis/drafts, docs/log/2026-12-01-pc1-*; from the review: README.md (dates, gates, row count), AGENTS.md and CLAUDE.md (the Cadence line only), ADRs 0023 and 0054 (dated amendment lines), the pronouns in docs/research/label-audit.md, docs/tasks/R1.md, docs/tasks/B6.md, packages/bench/PINS.md, docs/decisions/README.md, ADRs 0045 and 0049, cards PC5 to PC9, E9.5, E9.17, R1, docs/tasks/poc-plan.md and docs/tasks/backlog.md (one row).

From `docs/tasks/poc-plan.md` and ADR 0054. Lane: research. Week: W9 to W10, merged before 15 December 2026. Effort: M. Read AGENTS.md, ADR 0054, ADR 0023, `docs/research/preregistration.md` and `docs/roadmap.md` ("Where things stand, 2026-11-28") before starting.

Goal: `docs/research/preregistration.md`, `docs/roadmap.md` and `docs/research/prereg-v1-decisions.md` say what ADR 0054 decided: the full-size programme is the design of a confirmatory study this thesis does not run, and a pilot programme of five proofs of concept is registered beside it, with the new dates.

Why: Until this merges, three living documents still describe H1 live from 1 to 8 December as four shards, Gate C on 13 December and five confirmatory tests, and ADR 0054 contradicts them (`docs/log/2026-11-29-poc-finding-docs-still-describe-full-programme.md`).

Steps:

1. In the pre-registration, add a section "The pilot programme (ADR 0054)" above the hypotheses: the thesis's standing, the evidence tiers, the rule that a pilot decides nothing, the models (from card PC2), the samples and budget (from card PC3), and the statistics a pilot reports (the registered Wilson and BCa intervals, no p-value as a test, no Holm family).
2. Mark each of H1 to H5 as "confirmatory design, not executed in this thesis", keeping its text unchanged, and add its pilot beside it in one paragraph.
3. Rewrite the pre-tag conditions as the lead answers them (`docs/tasks/poc-plan.md`, section 6): which still hold for a pilot and which fall away. Record each in a `decision` entry.
4. Dates: the first live run on 15 December 2026; Gate C's criterion and date as the lead answers (`docs/tasks/poc-plan.md`, section 6).
5. In the roadmap, rewrite "Where things stand" and "What is left" from `git log` (the second absorb plan's 25 merges are still listed there as not started) and mark cards X2, X3, X5 to X11 as the confirmatory design, not run.
6. AGENTS.md and CLAUDE.md only if a command's description changes.

7. The results register's intro and its per-hypothesis "needs" text (`research/configs/results-register.json`, `research/scripts/results_register.py`), which still give 1 to 8 December, then `make results-register` and `make results-page`.

Files: docs/research/preregistration.md, docs/research/prereg-v1-decisions.md, docs/roadmap.md, docs/tasks/prereg-v1-plan.md, research/configs/results-register.json, research/scripts/results_register.py, docs/research/results.md, docs/research/results.html, docs/log/

Depends on: PC2 and PC3 for the models and the sizes it names; the lead's answers to the six open questions.

Acceptance: `make lint-docs`, `make results-register CHECK=1` and `pnpm exec vitest run scripts/test/tasks-and-decisions.test.ts`

Must not move: any registered config, cache key, cassette or MANIFEST row; the text of H1 to H5's registered statements.

Out of scope: running anything; the README (card PC9).
