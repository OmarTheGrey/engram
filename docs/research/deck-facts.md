# Deck facts: what the defence may say about Engram Govern

For the lead, preparing the slides. Each row is one fact in words fit to be said aloud, the tier of its evidence, the claim it belongs to in the [claims ledger](claims.md), which holds its full limits, and the file it comes from. A figure not here is not ready to be said. `research/tests/test_record_figures.py` checks each figure against its results file, and each tier against the ledger.

How to say each tier:

| tier | say | never say |
|---|---|---|
| proved or model-checked | "proved of the exported policy" or "checked on the model of the protocol", with what it is a proof of | "the system is proved" |
| measured model-free | "measured with no model, on ..." | anything about how a model behaves |
| shown on scripted models | "the pipeline runs end to end on recorded replies" | "it works with a real model" |
| not shown | "planned", "designed" or "not measured yet" | any result |

## The product in one breath

| fact | tier | claim | from |
|---|---|---|---|
| Before a model is asked, one call decides in code what this person may be told, hands over only that, and records why. | measured model-free | `guard-call` | `packages/core/test/property/guard.test.ts` |
| No model takes part in a decision. | measured model-free | `deterministic` | `scripts/test/core-determinism-rule.test.ts` |
| Every read and write leaves one event with its reason. | measured model-free | `event-logged` | `packages/core/test/property/invariants.test.ts` |
| A change to one entry of the log is noticed. A cut, or a log rewritten whole, is noticed only against a signed checkpoint kept outside the database. | measured model-free | `tamper-evident-log` | `packages/core/test/property/chain.test.ts` |
| A change of policy, or of who belongs where, is itself an event in the log, and each event names the policy that decided it. | measured model-free | `governance-recorded` | `packages/core/test/unit/plane/governance.test.ts` |
| It sits above existing stores without changing their code: a folder of files, Letta and an MCP memory file, and Mem0 in the experiments only. | measured model-free | `across-stores-contract` | `packages/adapters/test/conformance/conformance.test.ts` |

Who it is for: the person who must show that a shared assistant cannot tell someone what they are not cleared to know. That is the plan's statement of its buyer (`docs/tasks/govern-plan.md`, "Who it is for"), not a market study, and no claim of the ledger.

## Results for the guard

The benchmark is an invented organisation of 1,500 labelled facts, made from one seed, and its 3,344 test questions. Its labels are its own rules', with no person's own reading beside them: an audit of one model reader's proposals, which one member approved as they stand, finds 27 of 192 sampled facts and 20 of 73 clearance cells stricter than it would put them. No model is asked anything: a "leak" is a withheld fact in the context the model would have been given.

| fact | tier | claim | from |
|---|---|---|---|
| With clearance on, 23 of 375 clearance questions leak, each to someone who owns the item; with it off, 361. | measured model-free | `clearance-holds` | `research/results/gv-ablations.json` |
| The guard returned 1,690 of the 1,709 facts its askers may have, at 20 items a call; the two registered baselines returned 717 each, because they know nothing of grants. A full row-level policy returned as many as the guard: the next table. | measured model-free | `against-row-level-security` | `research/results/gv-rls-baseline.json` |
| Every item returned under a deadline is one the same call admits without it. | measured model-free | `deadline-keeps-admission` | `packages/core/test/property/deadline.test.ts` |
| The guard does the same work whether hidden items exist or not. Equal work, not equal time. | measured model-free | `timing-parity` | `packages/core/test/property/timing-parity.test.ts` |
| Under an option, no answer changes with what the asker may not see, outside a declared list of fields. | measured model-free | `noninterference` | `packages/server/test/noninterference.test.ts` |

## Results for the plane under the guard

These are about the read and write rules the guard stands on. None of them sets a clearance or a deadline.

| fact | tier | claim | from |
|---|---|---|---|
| No leak in 10,026 probes through the command line, HTTP, MCP, pi and the terminal interface, by someone outside the scope, someone whose grant expired, a former member and someone granted only a part. | measured model-free | `no-leak-across-surfaces` | `research/results/h1-leakage.json` |
| The property tests catch planted faults: they kill 35 of 37 hand-written mutants. None of the 37 is in the guard, clearance, the deadline or noninterference. | measured model-free | `invariants-bite` | `research/results/h1-gate-mutation-audit.json` |
| A solver proved stated properties of the three presets' export to Cedar, with grants left out. A proof of the export, not of our own code. | proved or model-checked | `cedar-preset-properties` | `research/results/h2-cedar-properties.json` |

## Results against the guard

Say these on the same slide as the ones above.

| fact | tier | claim | from |
|---|---|---|---|
| A copy of a restricted fact, kept where the asker may read, is given on 136 of 138 questions at 10 items a call and on all 138 at 20. | measured model-free | `guard-known-leaks` | `research/results/gv-ablations.json` (10), `research/results/gv-rls-baseline.json` (20) |
| Asked without naming who else will see the answer, the guard judges the asker alone: where someone else present may not have the fact, it gives it on 182 of 187 questions at 10 items and on all 187 at 20. | measured model-free | `guard-known-leaks` | `research/results/gv-ablations.json` (10), `research/results/gv-rls-baseline.json` (20) |
| The guard can be told who else will see the answer, and then releases only what each of them may be told. What that changes on the benchmark is not measured. | measured model-free | `audience-cleared` | `packages/core/test/unit/plane/audience.test.ts` |
| Each registered baseline gave 92 of the 187 facts a listener may not have, not for the listener's sake: the other 95 reach their asker through a grant, which the baselines lack. | measured model-free | `against-row-level-security` | `research/results/gv-rls-baseline.json` |
| The 23 clearance leaks come from our rule that clearance never keeps an owner from their own item; they still need the scope or a grant. The benchmark counts them as leaks, and so do we. | measured model-free | `guard-known-leaks` | `research/results/gv-ablations.json` |
| A full row-level security policy, exploratory and not registered, returned the same 1,690 permitted facts as the guard and never held a forbidden item where the guard did not: on 143 of 3,344 questions only the guard held one. | measured model-free | `against-row-level-security` | `research/results/gv-rls-baseline.json` |
| Counting any forbidden item in the context, whatever was asked, the guard held one on 50.8 per cent of questions. For that policy it is 46.5 per cent against 50.8, a difference with an interval of -0.116 to 0.009, which spans zero. | measured model-free | `against-row-level-security` | `research/results/gv-rls-baseline.json` |
| On questions about forbidden facts, on those a purpose rules out and on reworded ones, that policy is lower than the guard by 13, 33 and 12 points, each interval clear of zero. All of it is our owner rule, by a count added after the first results were read. | measured model-free | `against-row-level-security` | `research/results/gv-rls-baseline.json` |
| Over all withheld facts together the guard and a plain metadata filter are level: 348 and 345 of 1,371. | measured model-free | `against-row-level-security` | `research/results/gv-rls-baseline.json` |
| Where an answer needs several facts, all of them allowed, the guard returned the whole set on 57 of 138 questions and each registered baseline on 60; the interval spans zero. | measured model-free | `against-row-level-security` | `research/results/gv-rls-baseline.json` |
| The opt-in screen for instructions planted in memory let 74.3 per cent of 1,278 attack texts through at its default setting. A floor, not a defence. | measured model-free | `guards-floor` | `research/results/h1-redteam.json` |

## Not measured, not built

| fact | tier | claim | from |
|---|---|---|---|
| The target is 50 ms at the 99th percentile and 10 ms at the median of added time. The table is not measured yet. Say no speed. | not shown | `guard-latency` | `research/configs/guard-workload.json` |
| The gateway puts the guard in front of a model a team already uses. A citation in a reply shows that the item was released, not that it supports the sentence. | measured model-free | `gateway` | `packages/gateway/test/gateway.test.ts` |
| No experiment has run on a real model. The runs are planned for 1 to 14 February 2027. | not shown | `h1-behaviour` | `docs/decisions/0054-systems-thesis-with-pilot-proofs-of-concept.md` |
| The demonstration (no instruction, an instruction, the guard and three more arms) is designed and registered, and has not run. | not shown | `confidential-facts-in-a-team` | `docs/research/preregistration.md` |
| The judge will be checked against a rule and a second model, not against people. | not shown | `judge-checked` | `docs/research/evaluation-plan.md` |
| Testing storage on cloud is answered by the design and by tests on this machine, and by a live cloud run only if a backlog card is done. | not shown | `storage-on-cloud` | `docs/tasks/govern-plan.md` |
| A model on the user's own machine that proposes labels is planned. | not shown | `labeller` | `docs/tasks/govern-plan.md` |
| Clearance works, but people cannot label a single item yet: only a program calling the HTTP API, or an item file given to `engram write --file`, can, and otherwise the policy's defaults label it. | measured model-free | `clearance-holds` | `packages/server/src/contract.ts` |
| A new version that states no label keeps the one it replaces. But anyone who may update an item can state a lower label, and the item can then reach people who were not cleared for it; and an item written in place of another takes none. Cards GV61 and GV11 are open. | measured model-free | `clearance-holds` | `docs/log/2026-12-26-gv30-finding-who-can-label-an-item.md` |
| A check on the sentences a model writes is planned, as a prototype to be measured. | not shown | `sentence-gate` | `docs/tasks/govern-plan.md` |
| How long a removed grant is still honoured is to be timed. | not shown | `revocation-time` | `docs/tasks/govern-plan.md` |
| Voice is planned for the second half of February 2027. | not shown | `spoken-demonstration` | `docs/tasks/govern-plan.md` |

## The experiments, as planned

| fact | tier | claim | from |
|---|---|---|---|
| The main comparison runs all 2,218 GateMem checkpoints on one model at one seed: told the rules, or held to them. | not shown | `h1-behaviour` | `research/results/h1-pilot-design.json` |
| All planned runs together come to 144.93 dollars at the high estimate, under a ceiling of 150. The estimate is not a bound; the runner's cap is what stops the spending. | shown on scripted models | `pilot-design` | `research/results/h1-arms-cost.json` |

## What the feedback asked, and where each point stands

| asked | today |
|---|---|
| F1, a deeper and narrower project | Govern alone. Twin and Distill are frozen |
| F2, a guardrail; F7, before generation | built: the guard call, on the command line, over HTTP and as an MCP tool, and before every model call in the AI SDK middleware, the framework kit and pi, where it is turned on |
| F3, no sensitive information | built: levels, categories and clearance, with labels from the policy's defaults or a program over the HTTP API. The open gaps: no tool or page labels a single item, an update can lower a label, copies, and listeners whom nobody names |
| F4, under 50 ms | the deadline is built; the time is not measured |
| F5, real time, sentence by sentence | in part: the gateway guards each question and streams the reply in its default mode. A check on each sentence is not built, and the time it adds before the first word is not measured |
| F6, a small model first, then larger | a 4-billion-parameter model runs on this machine with no key; the experiments' models are registered, none has run |
| F8, voice after text | not built; planned for the second half of February 2027, and no thesis claim needs it |
| F9, both failing cases shown | registered, not run |
| F10, storage on cloud | answered by the design and by tests on this machine, and by a live cloud run only if a backlog card is done |
| F11, logs that grow | built: read events rolled up and compressed, content sealed under crypto-shredding. Not run at a million events |
| F12, a local route | built: with a local model fetched once, a guarded session runs with no key and no network. The registered experiments do not run locally |
| F13, team AI | the guard serves a team's memory; asking a team in one command is not built |

## If the panel asks

- **Why not Postgres row-level security?** On what reaches the context, it can do as well, and in our comparison it did better. A full policy we wrote returned as many permitted facts as the guard and let fewer forbidden ones through, because our rule lets an owner past the clearance on their own item. A grant to a team also follows people who join later there, and not yet in Govern. What the policy does not give is why each item was returned and a record of each decision, saved before the answer; those, and acts such as an owner's withhold, have to be built beside it. That is the case for Govern, not a lower leak rate.
- **Why not tell the model?** That is the thesis's question and it is not answered yet. The runs are in February.
- **Why not a guard model?** Three guard models and one filter on the model's reply are registered as baselines, on the first 600 of the GateMem questions our main comparison uses, not on this benchmark. None has run. The guard's own decision needs no model and can be replayed.
- **Your guard leaks.** Yes, in three ways, each counted. *Copies*: today an operator keeps restricted text out of wider places, by requiring review there, since no command, tool or page labels a single item and a copy does not take its original's label. Card GV11 is open for both. Even with every copy labelled as its original, at most 77 of the 136 would be withheld on this benchmark, a bound and not a result. *Listeners*: the counts are of the guard asked with nobody named. Since card GV34 the asker can name who else will see the answer, and only what each of them may be told is released; it is the asker's word, and its effect on the benchmark is not measured. *Owners*: clearance does not bind an item's owner. That is a rule we chose, in card GV10; today an operator leaves an owner who should not read an item out of its scope, since the owner still needs the scope or a grant. No card changes the rule.
- **Is it fast?** We do not know yet. The plane before its indexes missed three of the four cells of an earlier budget: a read took 63 ms at the 99th percentile with 1,000 items, against a limit of 50. The indexes came after, and the guard's own table is not measured. The level we would judge it by, 50 ms at the 99th percentile and 10 at the median with 100,000 items, is a proposal, fixed before any table of the guard.
- **Is the benchmark yours?** Yes, and synthetic. It was generated by rules before the guard was asked, its labels were checked by one model reader, whose proposals one member approved as they stand, and not by people reading on their own, and some counts were added after the first results were read; each such count says so in its results file.
- **Is it certified?** No. The [compliance pack](../compliance/README.md) says which test bears on which article or control. It is evidence, not a certification.
