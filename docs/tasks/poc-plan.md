# Plan: the proof-of-concept programme

Status: decided 2026-11-29 by the lead (`docs/tasks/lead-decisions.md`, "The lead's answers, 2026-11-29"; ADR 0054). Written by the orchestrating session. The cards are PC1 to PC9, with card X22 brought forward.

## 1. The question the lead asked

How far can the whole project be driven before a live model run is unavoidable, when the goal is not to run whole benchmarks but to prove the project in its entirety with cheap proofs of concept?

## 2. The answer

Everything about the system can be proved or measured with no live model. Only five claims about how a model behaves need one, and each of those can be shown at pilot size for a few dollars.

| tier | what it means | what it covers | cost |
|---|---|---|---|
| proved | a solver or model checker, over every case in a stated domain | the preset properties (card E2.18), the commit and erasure protocol (cards E1.5, E1.8) | none |
| measured model-free | a script over a benchmark's own data or a fixture | the plane's reach on GateMem, MEM-INV-Bench and LongMemEval, C4's walk, the leak suite, the mutation audit, fault injection, the red team, erasure residue, speed, cost, power | none |
| shown on scripted models | the pipeline end to end, replayed from cassettes | every runner and bench path: GateMem, LongMemEval, MERIT, tau2-bench, the lints, Distill's induce, validate and drift | none |
| shown at pilot size | a real model on a seeded subsample, an interval, no test | H1 to H5 as research questions | at most 250 dollars in all |
| not shown | stated as a limit | the confirmatory tests at registered size, the harness claim of H4 | none |

What a live model is needed for, and nothing else:

| question | what only a model can show | what is already shown without one |
|---|---|---|
| H1 | how often a model told the rules (C3, C4) breaks them, against enforcement (C5) | C4 and C5 are offered the same permitted items at all 2,218 GateMem checkpoints (`research/results/h1-c4-walk.json`); the leak suite has 0 leaks in 2,636 probes (`research/results/h1-leakage.json`) |
| H2 | what enforcement costs in usefulness | what each preset hides before any model runs (`research/results/h2-longmemeval-ttl.json`, `h2-frontier-axes.json`) |
| H3 | how precise model lints are on real output | the deterministic floor and the seeded-fault set (`research/results/h3-lint-floor.json`, `h3-fault-set.json`) |
| H4 | whether the violation rate under enforcement moves with the model | store independence, by the request-identity check (card X23, model-free) |
| H5 | whether validated procedures raise task success | the replay gate, the safety scan and drift on fixtures (cards D3, D5, D4) |

## 3. Decisions (ADR 0054)

1. A systems thesis. H1 to H5 are research questions answered at pilot size, not confirmatory tests.
2. A small pilot for each of the five, on a seeded subsample fixed before the run.
3. Models: the quantised DeepSeek build as pinned (paid), free OpenRouter endpoints, and Meta's Muse Spark as an optional further model.
4. At most 250 billed dollars for every live proof-of-concept run together, enforced by the runner.
5. The first live run is H1's pilot on 15 December 2026.
6. Pilots report an estimate, an interval and a sample size, and decide nothing.

## 4. The cards, in order

| card | title | needs a model | depends on |
|---|---|---|---|
| PC1 | The pre-registration restated: a systems thesis with pilots, and the new dates | no | the lead's approval of its text |
| PC2 | The pilot model roster: quantised DeepSeek, free endpoints, Muse Spark if listed | no (the keyless listing) | none |
| PC3 | The pilot design: seeded subsamples sized from the 250-dollar budget | no | PC2 |
| X22 | The runner enforces the spend cap (brought forward) | no | X20 (merged) |
| PC4 | The claims ledger: every thesis claim with its evidence tier | no | none |
| PC5 | H1's pilot, live from 15 December | yes | PC1, PC2, PC3, X22, the tag |
| PC6 | H4's pilot: the enforced condition across the roster | yes | PC5 |
| PC7 | H2's pilot: usefulness with and without enforcement | yes | PC5 |
| PC8 | H3's pilot: model lints on the seeded-fault set | yes | PC5, L10 |
| PC9 | H5's pilot, and the read-out of all five | yes | PC5, H5P's approval |

Model-free work that continues beside them, already carded: the five open cards of the second absorb plan (E2.16, E9.13, E9.14, E8.8, E2.20), X23 (the request-identity check), L10 (the contradiction prompt), the follow-ups RD2 and ERASE-RES, and the README and recorded demonstration.

## 5. What this plan retires

Nothing is deleted. Cards X2 and X3 (H1 at full size), X5 to X9 (the frontier at full size), X10 and X11 stay as the confirmatory design that this thesis does not execute; PC1 marks them so in the roadmap. The full-size configs, the cost table and the power rows stay committed and are not run.

## 6. Open for the lead

1. Gate C's new criterion and date. Recommended: "H1's pilot table exists on M1 with intervals", at the end of week 11, 20 December 2026.
2. Whether `prereg-v1` is still tagged and deposited on Zenodo once PC1 has rewritten it. Recommended: yes, before 15 December, so the pilot design is dated before its first call.
3. The label audit (pre-tag condition 1). Recommended: keep it for GateMem and MEM-INV-Bench, since the pilots score on the same labels.
