# ADR 0054: A systems thesis with pilot-size proofs of concept; the full benchmark programme is not run

Status: accepted, 2026-11-29. Decisions 1, 5 (first sentence), 6 (first sentence, to "under 250 US dollars") and 8 (first sentence) are the lead's own answers of that day (`docs/tasks/lead-decisions.md`, "The lead's answers, 2026-11-29"); the rest carries them out and is the orchestrating session's, under the lead's delegation of 2026-11-28, and the lead may overturn any of it
Deciders: the lead, for the five answers; the orchestrating session, under the delegation, for how they are carried out
Supersedes: nothing whole. It amends ADR 0016 (statistics): the Holm correction across the five hypotheses (its items 8 and 10) applies to the confirmatory design only, since a pilot runs no test (decision 4). It voids the run dates in ADR 0023's amendment (item 18: H1 live from 1 to 8 December). It keeps ADR 0017, the lead's "Seed first" answer of 2026-11-26 and every rule of AGENTS.md; the one relaxation it would need is proposed, not decided (decision 5).

## Context

The pre-registration (v1, drafted and untagged) plans five confirmatory tests, H1 to H5, on whole benchmarks: 26,616 GateMem sessions for H1 alone, and 1,159 to 5,227 dollars at list prices for the whole programme (`research/results/h2-cost-table.json`, `decided.totals.openrouter-prices.d-lead.dollars`). The lead does not intend to run whole benchmarks. The lead's stated goal on 2026-11-29 is cheap proofs of concept of the project in its entirety, so that it is proven and valid.

Most of the project needs no model at all. The plane never calls a model (AGENTS.md rule 4), so its correctness, its reach on each benchmark's own data, its robustness, its cost and its speed are measured or checked model-free, and the results register already holds 35 such rows (`docs/research/results.md`). What no model-free method can show is how a model behaves: whether a model told the rules breaks them more than enforcement does (H1), what enforcement costs in usefulness (H2), how precise model lints are on real output (H3), whether the result holds across models (H4), and whether validated procedures raise task success (H5).

Amendment of 2026-12-01 (card PC1, after card L10 merged): card L10's longer contradiction prompt raised H3's lint estimate in the cost table (`docs/log/2026-12-01-l10-finding-cost-figures-for-pc1.md`), so the whole programme's figure above now reads 1,165.63 to 5,235.28 dollars at list prices for 348,845 to 660,299 calls (`research/results/h2-cost-table.json`, `decided.totals.openrouter-prices.d-lead.dollars` and `.calls`); the text above is kept as accepted.

## Decision

1. **The thesis is a systems thesis with pilot-size proofs of concept** (the lead's answer). H1 to H5 are not run as confirmatory tests; each is answered at pilot size as a proof of concept, a small pilot on a real model for each of the five (the lead's answer).
2. **The pre-registration records the design, not a test that was run.** `docs/research/preregistration.md` is rewritten once, before any live call (card PC1), to say so: the full-size programme stays in it as the design of a confirmatory study that this thesis does not execute, and the pilot programme is written beside it with its samples, models, statistics and budget. Whether that text is then tagged `prereg-v1` and deposited, as ADR 0023 has it, is open for the lead (`docs/tasks/poc-plan.md`, section 6).
3. **Evidence tiers.** Every claim of the thesis carries one tier, and no claim is worded above its tier: proved or model-checked (a solver over all requests in a stated domain, or a model checker to a stated bound, each naming what it is a proof of); measured model-free (a script, a property test or a trace replay over a benchmark's own data, a fixture or the real plane, no model); shown on scripted models (the pipeline end to end, from cassettes); shown at pilot size (a real model, a seeded subsample); not shown. Card PC4 generates the ledger of claims and tiers.
4. **Pilots decide nothing.** A pilot reports its estimate with the interval already registered for that quantity (ADR 0016) and its sample size. It reports no p-value as a test, takes no part in a Holm family and is never written as "supports" or "rejects" a hypothesis. It uses no statistic the pre-registration does not already name. A pilot row's status in the results register is `pilot`, a new status beside `proof of concept` (added by card PC4).
5. **Models.** A mix of the quantised DeepSeek build, free OpenRouter models, and Meta's Muse Spark as an optional further model (the lead's answer). The quantised build is the registered M1 as pinned: DeepSeek V4 Pro on Wafer's `wafer/us` endpoint, a 4-bit (mxfp4) build, disclosed wherever its numbers appear (the lead's answer of 2026-11-27). Card PC2 pins each further model by id, endpoint and date. Every pilot endpoint honours `seed`, as the lead's answer of 2026-11-26 requires. Proposed, not decided: if too few free endpoints honour `seed`, letting pilots use one that does not, labelled as unseeded and never pooled, would relax that answer, and it goes to the lead as a question first. The judges (GPT-4o), the reference check B1 (GPT-5.4) and any user simulator H5 needs are paid models outside the mix the lead named; whether they stay as registered inside the ceiling is also the lead's (section 6 of the plan).
6. **Budget.** All live proof-of-concept runs together cost under 250 US dollars (the lead's answer), counted in billed dollars with judges, the smoke run and B1 included. The runner enforces the ceiling before the first pilot (card X22, brought forward). Proposed split, which card PC3 may rebalance inside the total: H1 125, H2 50, H3 25, H4 25, H5 25.
7. **Samples.** Each pilot draws a seeded subsample of its registered benchmark by a rule fixed in a config before the run (card PC3), sized by the cost script from the budget, never chosen after seeing output. The drawn item ids are committed, so a later confirmatory study can exclude them.
8. **Order and dates.** The first live run is on 15 December 2026, on the quantised DeepSeek build (the lead's statement). Proposed: it is H1's pilot, and the others follow in the order H4, H2, H3, H5, each after its design row exists. Model-free and scripted work comes first and continues throughout. The earlier dates (H1 live from 1 to 8 December as four shards, Gate C on 13 December) no longer hold; Gate C's new criterion and date are the lead's to set (section 6 of the plan).
9. **What does not change.** The plane, its presets, the conditions C1 to C7, the benchmarks and their pins, the judges' prompts, the cache key, and every registered result and MANIFEST row. Tuning on evaluation items stays forbidden (the lead's answer of 2026-11-28): a pilot's items are evaluation items.
10. **Reproduction.** A pilot's live cassettes are deposited as ADR 0036 has it, by the card that runs it, so its row reproduces from a clone by replay with zero new calls.

## Alternatives considered

- **Keep the registered plan and defer it.** Report pilots as exploratory and leave H1 to H5 as hypotheses awaiting money. Not chosen by the lead. Against it: the thesis would rest on tests it never ran.
- **Re-register the tests at pilot size.** Honest, but underpowered by construction: H4's equivalence test needs 761 items per arm (`research/results/h4-power.json`), and a pilot a tenth of that size would be inconclusive whatever the truth. Not chosen by the lead.
- **Zero live calls.** Everything the thesis claims would be checked, measured model-free or scripted, and the five behavioural questions would have no real-model evidence at all. The lead chose a budget above zero.
- **One hypothesis alone on a real model.** Offered as "H1 scaled down, rest scripted"; the lead chose a small pilot for each of the five.
- **Free endpoints only.** No spend, but free endpoints are rate limited and may change without notice; the lead's mix keeps one paid, pinned, seeded model.

## Consequences

- The cost table, the power computations and the full-size configs stay as they are, as the record of the confirmatory design; none is run.
- `docs/research/preregistration.md`, `docs/roadmap.md`, the README and the results register's wording are rewritten by cards PC1 and PC9; until PC1 merges they still describe the full programme and the December dates, and this ADR is the authority where they disagree.
- No sharded H1 runs, so there is no `MERGE=4`. Cards that waited on it (X22, X23, L10, and the unregistered row E2.16 moves) wait instead on what the plan names for each (`docs/tasks/poc-plan.md`, section 4).
- The lead's answer of 2026-11-28 (all thirty cards of the second absorb plan merge before the tag, and nothing a registered config runs merges between the tag and H1's merge) was written for the full-size run. How it applies now, and whether the five open cards still come before the tag, is the lead's (section 6 of the plan). Until answered, no code a pilot config runs changes between the merge of the last card that pilot depends on and its run; cards X22 and L10 are among those cards and land first.
- The thesis's methods chapter states the tier of every claim, and its limitations chapter states that no confirmatory test was run and why.
- Changing this decision needs a new ADR and a `decision` log entry.

## Sources

- `docs/tasks/lead-decisions.md`, "The lead's answers, 2026-11-29", and the answers of 2026-11-26, 2026-11-27 and 2026-11-28
- `docs/research/preregistration.md`, `docs/research/results.md`, `research/results/h2-cost-table.json`, `research/results/h4-power.json`
- `docs/decisions/0016-statistics.md`, `docs/decisions/0017-cached-metered-seeded-model-calls.md`, `docs/decisions/0023-preregistration-in-repo.md`, `docs/decisions/0036-cassettes-beyond-the-repository.md`
- `docs/tasks/poc-plan.md`
