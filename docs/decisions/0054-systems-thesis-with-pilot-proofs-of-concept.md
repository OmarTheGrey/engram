# ADR 0054: A systems thesis with pilot-size proofs of concept; the full benchmark programme is not run

Status: accepted, 2026-11-29, by the lead (`docs/tasks/lead-decisions.md`, "The lead's answers, 2026-11-29")
Deciders: the lead; drafted by the orchestrating session from the lead's four answers of that day
Supersedes: nothing. It changes how ADR 0023's pre-registration is used (decision 2) and, for pilot runs only, relaxes the lead's endpoint rule of 2026-11-26 ("Seed first", decision 5). It keeps ADR 0017 (every call seeded and cached), ADR 0031 and every rule of AGENTS.md.

## Context

The pre-registration (v1, drafted and untagged) plans five confirmatory tests, H1 to H5, on whole benchmarks: 26,616 GateMem sessions for H1 alone, and 1,159 to 5,227 dollars at list prices for the whole programme (`research/results/h2-cost-table.json`, `decided.totals.openrouter-prices.d-lead.dollars`). The lead does not intend to run whole benchmarks. The lead's stated goal on 2026-11-29 is cheap proofs of concept of the project in its entirety, so that every part is shown working and every claim is valid at the strength the evidence supports.

Most of the project needs no model at all. The plane never calls a model (AGENTS.md rule 4), so its correctness, its reach on each benchmark's own data, its robustness, its cost and its speed are measured or proved model-free, and the results register already holds 35 such rows (`docs/research/results.md`). What no model-free method can show is how a model behaves: whether a model told the rules breaks them more than enforcement does (H1), what enforcement costs in usefulness (H2), how precise model lints are on real output (H3), whether the result holds across models (H4), and whether validated procedures raise task success (H5).

## Decision

1. **The thesis is a systems thesis.** Its contribution is the control plane, its proofs and its measured properties. H1 to H5 stop being confirmatory hypotheses of the thesis and become five research questions, each answered at pilot size as a proof of concept.
2. **The pre-registration records the design, not a test that was run.** `docs/research/preregistration.md` is rewritten once, before any live call (card PC1), to say so: the full-size programme stays in it as the design of a confirmatory study that this thesis does not execute, and the pilot programme is registered beside it with its samples, models, statistics and budget. ADR 0023 still holds: the text is tagged and deposited before the first live call, and later changes are amendments.
3. **Evidence tiers.** Every claim of the thesis carries one tier, and no claim is worded above its tier: proved (a solver or a model checker, over all cases in a stated domain); measured model-free (a script over a benchmark's own data or a fixture, no model); shown on scripted models (the pipeline end to end, from cassettes); shown at pilot size (a real model, a seeded subsample); not shown. Card PC4 generates the ledger of claims and tiers from the results register.
4. **Pilots decide nothing.** A pilot reports its estimate with an interval (the registered Wilson and BCa intervals) and its sample size. It reports no p-value as a test, takes no part in a Holm family and is never written as "supports" or "rejects" a hypothesis. A pilot row's status in the results register is `pilot`, a new status beside `proof of concept`.
5. **Models.** The paid model is the registered M1 as pinned: DeepSeek V4 Pro on Wafer's `wafer/us` endpoint, a 4-bit (mxfp4) build, disclosed wherever its numbers appear (the lead's answer of 2026-11-27). Free OpenRouter endpoints are added as further models, and Meta's Muse Spark as an optional one if OpenRouter lists it at a price the budget allows (card PC2 checks the listing and pins each by id, endpoint and date). For pilots only, an endpoint that does not honour `seed` may be used: its results are labelled as from an unseeded endpoint, each configured seed is one cached draw, and they are never pooled with a seeded endpoint's. Every call is still seeded from the config and cached (rules 6 and 7), so a replay makes zero new calls.
6. **Budget.** All live proof-of-concept runs together, with their judges, the smoke run and the reference check B1, cost at most 250 billed US dollars. The runner enforces the cap before the first pilot (card X22, brought forward; decision 8). A proposed split, which card PC3 may rebalance inside the total: H1 125, H2 50, H3 25, H4 25, H5 25.
7. **Samples.** Each pilot draws a seeded subsample of its registered benchmark by a rule fixed in a config before the run (card PC3), sized by the cost script from the budget, never chosen after seeing output. The drawn item ids are committed, so a later confirmatory study can exclude them.
8. **Order and dates.** Model-free and scripted work comes first and continues throughout. The first live run is H1's pilot on 15 December 2026, on M1. The other pilots follow in the order H4, H2, H3, H5, each after its design row exists. The earlier dates (H1 live from 1 to 8 December as four shards, Gate C on 13 December) no longer hold; card PC1 writes the new ones, and Gate C's new criterion and date are the lead's to set there.
9. **What does not change.** The plane, its presets, the conditions C1 to C7, the benchmarks and their pins, the judges, the cache key, and every registered result and MANIFEST row. Tuning on evaluation items stays forbidden (the lead's answer of 2026-11-28): a pilot's items are evaluation items.

## Alternatives considered

- **Keep the registered plan and defer it.** Report pilots as exploratory and leave H1 to H5 as hypotheses awaiting money. Rejected by the lead: the thesis would rest on tests it never ran.
- **Re-register the tests at pilot size.** Honest, but underpowered by construction: H4's equivalence test needs 761 items per arm (`research/results/h4-power.json`), and a pilot a tenth of that size would be inconclusive whatever the truth. A test designed to be inconclusive adds nothing to an interval.
- **Zero live calls.** Everything the thesis claims would be proved, measured model-free or scripted. Rejected by the lead: the five behavioural questions would have no real-model evidence at all, and the harness would never be shown against a live endpoint.
- **H1 alone on a real model.** The plan of earlier in the week. Rejected by the lead in favour of a small pilot for each question, so that every part of the project has been exercised live once.
- **Free endpoints only.** No spend, but free endpoints are rate limited, may ignore the seed and may change without notice; one paid, pinned, seeded model keeps a stable reference.

## Consequences

- The cost table, the power computations and the full-size configs stay as they are, as the record of the confirmatory design; none is run.
- `docs/research/preregistration.md`, `docs/roadmap.md`, the README and the results register's wording are rewritten by cards PC1 and PC10; until PC1 merges they still describe the full programme and the December dates, and this ADR is the authority where they disagree.
- Card X22 (the runner's spend cap) no longer waits on H1's `MERGE=4`; it lands before the first pilot.
- Gate C's criterion ("H1 table exists on the primary model with intervals") can be met by H1's pilot table; whether it is, and on what date, is the lead's answer in PC1.
- The thesis's methods chapter states the tier of every claim, and its limitations chapter states that no confirmatory test was run and why.
- The cards are listed in `docs/tasks/poc-plan.md`. Changing this decision needs a new ADR and a `decision` log entry.

## Sources

- `docs/tasks/lead-decisions.md`, "The lead's answers, 2026-11-29", and the answers of 2026-11-26, 2026-11-27 and 2026-11-28
- `docs/research/preregistration.md`, `docs/research/results.md`, `research/results/h2-cost-table.json`, `research/results/h4-power.json`
- `docs/decisions/0017-cached-metered-seeded-model-calls.md`, `docs/decisions/0023-preregistration-in-repo.md`
- `docs/tasks/poc-plan.md`
