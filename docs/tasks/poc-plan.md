# Plan: the proof-of-concept programme

Status: decided 2026-11-29 by the lead (`docs/tasks/lead-decisions.md`, "The lead's answers, 2026-11-29"; ADR 0054). Written by the orchestrating session. The cards are PC1 to PC9, with card X22 brought forward.

## 1. The question the lead asked

How far can the whole project be driven before a live model run is unavoidable, when the goal is not to run whole benchmarks but to prove the project in its entirety with cheap proofs of concept?

## 2. The answer

Everything about the system can be proved or measured with no live model. Only five claims about how a model behaves need one, and each of those can be shown at pilot size for a few dollars.

| tier | what it means | what it covers | cost |
|---|---|---|---|
| proved or model-checked | a solver over all requests in a stated domain, or a model checker to a stated bound | the preset properties, proved of the Cedar export and modulo grants (card E2.18); the commit and erasure protocol, model-checked on the Quint model to a bound (card E1.5) | none |
| measured model-free | a script, a property test or a trace replay, over a benchmark's own data, a fixture or the real plane | the eleven invariants and card TW61's content kind property, the Quint traces replayed on the plane (card E1.8), the plane's reach on GateMem, MEM-INV-Bench and LongMemEval, C4's walk, the leak suite, the mutation audit, fault injection, the red team, erasure residue, speed, cost, power | none |
| shown on scripted models | the pipeline end to end, replayed from cassettes | every runner and bench path: GateMem, LongMemEval, MERIT, tau2-bench, the lints, Distill's induce, validate and drift | none |
| shown at pilot size | a real model on a seeded subsample, an interval, no test | H1 to H5 as research questions | under 250 dollars in all |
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
3. Models: the quantised DeepSeek build as pinned (paid), free OpenRouter models, and Meta's Muse Spark as an optional further model.
4. Under 250 dollars for every live proof-of-concept run together, enforced by the runner.
5. The first live run is on 15 December 2026, on the quantised DeepSeek build.

Items 1 to 5 rest on the lead's five answers, quoted in `docs/tasks/lead-decisions.md`; the wording here is the session's, and so are "research questions", "fixed before the run" and "enforced by the runner". Also the session's, under the delegation, and open to the lead: the evidence tiers; pilots report an estimate, an interval and a sample size and decide nothing; H1's pilot first, then H4, H2, H3, H5; the proposed budget split.

## 4. The cards, in order

| card | title | needs a model | depends on |
|---|---|---|---|
| PC1 | The pre-registration restated: a systems thesis with pilots, and the new dates | no | PC2, PC3, the lead's answers and approval of its text |
| PC2 | The pilot model roster: quantised DeepSeek, free endpoints, Muse Spark if listed | no (the keyless listing) | none |
| PC3 | The pilot design: seeded subsamples sized from the 250-dollar budget | no | PC2 |
| X22 | The runner enforces the spend cap (brought forward; no longer waits on `MERGE=4`) | no | X20 (merged) |
| PC4 | The claims ledger: every thesis claim with its evidence tier | no | none |
| PC5 | H1's pilot, live from 15 December | yes | PC1, PC2, PC3, PC4, X22; the tag if the lead keeps it |
| PC6 | H4's pilot: the enforced condition across the roster | yes | PC5 (its live runs ended), PC2 |
| PC7 | H2's pilot: usefulness with and without enforcement | yes | PC6 (its live runs ended), PC5, PC3 |
| PC8 | H3's pilot: model lints on the seeded-fault set | yes | PC7 (its live runs ended), L10, the per-call cap check for lint runs |
| PC9 | H5's pilot, and the read-out of all five | yes | PC8 (its live runs ended), H5P's approval, the H5 harness card |

The live pilots run strictly one after another, H1, H4, H2, H3, H5, each after the previous pilot's live runs end: card PC3 caps each pilot at the running total of the planned estimates in that order, and every cap sums the same ledgers, so a pilot run early or beside another would spend a later pilot's room (card PC3's verification, N-2).

Model-free work that continues beside them: the five open cards of the second absorb plan (E2.16, E9.13, E9.14, E8.8, E2.20), X23 (the request-identity check) and L10 (the contradiction prompt), all carded; and, not yet carded, the follow-ups on existence oracles and on purging store residue, and the README with a recorded demonstration.

Cards that waited on H1's `MERGE=4`, which no longer happens: X22 lands before PC5; L10 lands before PC8; X23 may land at any time (its new MANIFEST row moves nothing a pilot reads); E2.16's unregistered row moves in its own PR. Each card's own Depends line is amended by a note at its head.

## 5. What this plan retires

Nothing is deleted. Cards X2 and X3 (H1 at full size), X5 to X9 (the frontier at full size), X10 and X11 stay as the confirmatory design that this thesis does not execute; PC1 marks them so in the roadmap. The full-size configs, the cost table and the power rows stay committed and are not run.

## 6. Open for the lead

Answered on 2026-12-01: the lead accepted every recommendation below except 5, whose judges became `openai/gpt-6.1-terra` (`docs/tasks/lead-decisions.md`, "The lead's answers, 2026-12-01"). Card PC1 writes them into the pre-registration and the roadmap.

1. Gate C's new criterion and date, and what becomes of its go-or-pivot clause now that a pilot decides nothing. Recommended: "H1's pilot table exists on M1 with intervals", at the end of week 11, 20 December 2026, with no pivot attached.
2. Whether `prereg-v1` is still tagged and deposited on Zenodo once PC1 has rewritten it. Recommended: yes, before 15 December, so the pilot design is dated before its first call.
3. The label audit (pre-tag condition 1). Recommended: keep it for GateMem and MEM-INV-Bench, since the pilots score on the same labels.
4. Whether a pilot may use a free endpoint that does not honour `seed`, labelled and never pooled. It would relax the answer of 2026-11-26 ("Seed first"). Recommended: only if card PC2 finds fewer than two free endpoints that honour it.
5. Whether the paid judges (GPT-4o), B1's GPT-5.4 and the user simulator H5 would need stay as registered, inside the ceiling. They are outside the mix the lead named. Recommended: yes, since a changed judge is a changed benchmark.
6. How the answer of 2026-11-28 applies now: whether the five open cards of the second absorb plan still merge before the tag, and what replaces the freeze between the tag and H1's merge. Recommended: the five merge when ready, and no code a pilot config runs changes between the merge of the last card that pilot depends on and its run (so X22 and L10 land first, as the table in section 4 orders them).
