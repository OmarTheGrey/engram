# The Govern plan: a real-time memory guardrail for team AI

Written on 2026-12-13 by the orchestrating session, under the lead's instruction of 2026-12-03 and the lead's words of 2026-12-13: "i want to incorporate these notes into what we already do with govern and make it a bigger better product than both what exists and what's proposed", then "think like a senior ai engineer at a faang company and cover all possible angles in the overhaul". ADR 0072 records the decisions; the cards are GV1 to GV30 in `docs/tasks/`.

Every number below is either measured, with the file it comes from, or proposed, and says which. A proposed number is a target for the lead's acceptance, not a result.

## 1. Where the plan comes from

The project's feedback meeting asked for a narrower and deeper product. Its notes, given to the session on 2026-12-13, are the requirements this plan answers:

| | What the feedback asked | Where it is answered |
|---|---|---|
| F1 | A deeper scope, a niche, said more than once by a supervisor | sections 2 and 13 |
| F2 | Focus on a guardrails agent | section 5 |
| F3 | Do not reveal sensitive information | sections 5 and 6 |
| F4 | Under 50 ms; the customer would trade accuracy for latency; a supervisor asked for balance | sections 3 and 5 (the deadline) |
| F5 | Real-time processing: a sentence generated as fast as possible | sections 5 and 7 (the sentence gate) |
| F6 | Test on a small model and scale up | section 11 (the model ladder) |
| F7 | Guardrails before generation | section 5 |
| F8 | Test on text, then on voice | section 12, phases 3 and 6 |
| F9 | A proof of concept on both cases: with instructions it fails, without instructions it fails | section 11 (the three-way demonstration) |
| F10 | Test storage on cloud | section 8 |
| F11 | Handle the logs growing at a bigger scale, for example by compression | section 8 |
| F12 | A local AI route | sections 7 and 11 |
| F13 | Team AI as a way of communicating inside an organisation, from an attendee | section 7 |

## 2. The product

Govern is the real-time memory guardrail for team AI. A team's assistant answers from shared memory; before the model generates a word, Govern decides in code what this asker may be told, inside a stated latency budget, and records why. It runs with no key and no network on a local model, or over a cloud database, with the same decisions.

What "bigger and better than both" means:

| | Govern today | What the feedback proposed | This plan |
|---|---|---|---|
| Decision | The read filter by scope and grant; 0 leaks in 9,530 probes (`research/results/h1-leakage.json`) | A guardrail before generation | One guard call with a deadline, stage timings and a decision id |
| Sensitive content | Secrets and personal data held at write; no label on what is merely confidential | Do not reveal sensitive information | A sensitivity label on every item, a clearance per reader and purpose, labels that any source may raise and only an owner or reviewer may lower |
| Latency | A read's p99 is 63.4 ms at 1,000 items and 203.4 ms at 10,000 (`research/results/h2-perf-budget.json`) | Under 50 ms | A proposed service level of 50 ms at p99 with 100,000 items in reach, and a deadline that gives up recall, never confidentiality |
| Real time | None | A sentence as fast as possible | The guard ahead of the first token, and a sentence gate ahead of each sentence shown or spoken |
| Proof | H1's design, not yet run | Both failing cases shown | The three-way demonstration on a local model, a model ladder, then H1's pilot |
| Use | Policy, lints, review, audit | Team AI | Ask a team or the organisation, with citations and an AI label |
| Scale | A log tested to 20,000 events; one SQLite file or one Postgres database, never archived | Cloud storage, logs that grow | Sealed, compressed, archived log segments, snapshots, a cloud database and an object store |
| Voice | None | Voice after text | A local speech loop behind the same guard |

## 3. Goals, proposed service levels and non-goals

Goals, each with the check that shows it:

1. **Confidentiality.** No guarded context holds an item outside the asker's reach or above the asker's clearance. Shown by the leak suite, a twelfth invariant (clearance) and the mutation audit.
2. **Latency.** Proposed: the guard's own added time is at most 50 ms at p99 and 10 ms at the median with 100,000 items in reach, on the reference machine, on SQLite and on Postgres. Shown by `make perf-budget`, rewritten for the guard call.
3. **Deadline.** A call that names a deadline returns by it. What it returns is always a subset of what the same call would return with no deadline. Shown by a thirteenth invariant.
4. **Timing parity.** The guard's time does not depend on how many items the asker may not read. Shown by a property over stores that differ only in hidden items.
5. **Scale.** Proposed: appending stays constant in the log's length to 10 million events; a sealed segment compresses and still verifies. Shown by `make test-scale`, extended.
6. **Portability.** The same decisions on a laptop with no network and on a cloud database. Shown by the conformance suite on both.
7. **Evidence.** The three-way demonstration on a local model, then H1's and H4's pilots.

Non-goals: a model that decides (section 4, rule 1); moderating what a model knows from its own weights; acting for a person (sending, scheduling); cloning a voice or a likeness; new Twin or Distill features (section 13).

## 4. The rules every card keeps

1. **Code decides.** No model is called on the guard path. AGENTS.md rule 4 stands. A model on the path cannot meet 50 ms and cannot be replayed.
2. **A model may only tighten.** A model may propose a higher sensitivity for an item, off the guard path. It never lowers one and never admits a read. A wrong label then costs recall, never confidentiality.
3. **The deadline gives up recall, never confidentiality.** Under time pressure the guard returns fewer items. It never skips a check.
4. **Fail closed.** A store that is down, a log that is locked, a cache that is stale or a deadline that has passed gives an empty context and a recorded reason, never an ungoverned read.
5. **No decision without its record.** The context is released only after its event has committed. Batching may amortise the commit; it may not skip it.
6. **Every cache is derived from the log.** It is keyed by the log's head (its last seq, with the chain's head where the handle keeps the chain) and can be rebuilt from events alone.
7. **The registered bytes hold.** Every new behaviour is an option that is absent in the three registered presets, or leaves their decisions byte for byte the same. Each card says which, and reruns the fixtures.
8. **The MCP is the main surface.** Every capability is a tool of the agent profile, with a surface test and a tested skill example.
9. **One schema change per pull request** (AGENTS.md rule 5).

## 5. The guard path

One call, `Plane.guard`, served as `POST /guard` and the MCP tool `memory_guard`. It takes the asker, the question, a purpose and an optional deadline. It returns the admitted, ranked context, a decision id, the time spent in each stage and whether the deadline cut the ranking short.

| Stage | What it does | Proposed share of 50 ms |
|---|---|---|
| 1. Resolve | The asker's memberships, live grants and clearance, from a snapshot keyed by the log's head | 2 ms |
| 2. Fetch | Candidates by an index over scope, status, validity and sensitivity, matched by a text index the plane keeps | 15 ms |
| 3. Filter | The pure read decision, unchanged, plus the clearance check | 5 ms |
| 4. Rank | Relevance, confidence and recency, each explained; stops at the deadline with what it has | 10 ms |
| 5. Record | One event, committed, before the context leaves | 8 ms |
| Margin | | 10 ms |

Why the present read misses its budget is known (`docs/architecture.md`, "Latency budget"): every call reads whole tables, a read hashes every reachable item three times, and an allowed write reads every read event in the log. Cards GV3 to GV6 remove each cause. The index fetches only what the asker can reach, which is also what gives timing parity: hidden items are never touched.

The trade the feedback named, latency against accuracy, exists only in stage 4. Access and clearance are exact at any deadline. A caller that wants an answer in 20 ms gets fewer candidates ranked; a caller that waits gets the full ranking. That is the balance, set per call and recorded.

## 6. Sensitivity

An item carries a sensitivity: one of `public`, `normal`, `private`, `sensitive`, the four levels the schema already names (`SensitivityLevel`, used by card TW11's withholds). A policy sets the default for each scope level and class, and a clearance for each reader level and purpose: the highest sensitivity that purpose reaches.

Where a label comes from, in order of trust:

1. The writer states it, as a person.
2. Deterministic packs raise it: the secret, personal-data and identifier rules the plane already holds.
3. A local model proposes a raise, as a runner job after the write, never on the guard path.

Any source may raise a label. Only the item's owner acting as a person, or a reviewer through the approval queue, may lower one. This is how the plan answers the open problem the companion paper names, labels without a model in the decision: the model's error is made one-sided.

## 7. Team AI, the local route and the sentence gate

**Ask a team.** `engram ask`, `POST /ask` and the MCP tool `team_ask` answer a question from a team's or the organisation's memory as the asker. The guard returns the context; the caller's own model, local or hosted, composes; core admits only citations of that context and puts the AI label first. This generalises cards TW13, TW15 and TW17 from one person's twin to a scope. The plane calls no model.

**The local route.** The demonstration, the labeller and the assistant all run on the local model the repository already pins and runs (card TW48; its weights are fetched once by `make local-model`), with no key and no network.

**The sentence gate.** Optional, off by default. Each sentence a model produces is checked, before it is shown or spoken, against keyed fingerprints of content the asker may not read. A match holds the sentence. It is a second line for text that reached the model by a path other than memory. It catches copies, not paraphrase, and says so.

## 8. Scale: the log, the projection and the cloud

- **Segments.** The log is cut into segments. A segment is sealed by a signed checkpoint, compressed and moved to an archive. The live database keeps the head segment. `engram log verify` checks the chain of checkpoints and any segment on request.
- **Erasure and archives.** A sealed segment is not rewritten. A log is therefore archived only under `erasure.mode: shred`, where destroying a person's key makes their content unreadable in every copy. Under redaction the segment stays live.
- **Snapshots.** The item projection is saved at each seal, so opening a log replays the tail, not the history.
- **Read events.** At team scale reads outnumber writes. They are batched at commit, sealed with their segment, and no write scans them: budgets read counters kept as events append.
- **Cloud.** The log on a managed Postgres, the archive and a fifth store adapter on an object store with the S3 interface, tested in process against a fake and once live. One writer per served log is stated and enforced (the handles of one machine that share a log without a server keep card E2.6's cross-handle lock); a read is served only at the log's head, so a revoked grant is never honoured from a stale copy.
- **Tenants.** One log and one operator key per organisation. No query spans two.

## 9. Security

| Threat | Control |
|---|---|
| A colleague asks for what was not shared | Reach and clearance, exact at any deadline |
| A colleague infers existence from timing | Timing parity (goal 4) |
| A colleague infers existence from counts | Counts cover only what the asker could be granted; withheld items are not counted (card TW11) |
| Text planted in memory steers the model | The injection screen at write, the memory tag at read; a measured floor, not a defence (`research/results/h1-redteam.json`: 26 percent stopped) |
| A wrong label | Labels only tighten without a person; lowering is a governed act |
| Someone with database access rewrites history | The hash chain and checkpoints kept outside |
| An archive is read after an erasure | Shred mode only (section 8) |
| Overload | Fail closed, with a recorded reason |

Stated limits: several permitted items may add up to something sensitive; a model may paraphrase what it learnt elsewhere. Neither is claimed.

## 10. Reliability and operations

Each stage reports its time as a span and a histogram. `engram guard stats` and the inspector show the service level against the budget. `make guard-load` drives seeded askers at a stated rate and asserts that an overloaded guard returns less and never more. Faults are injected in the stateful model: a store down, a log locked, a snapshot stale, a deadline passed.

## 11. How each claim is shown

- **Correct:** invariants 12 and 13, timing parity, the leak suite with a probe per new route, the mutation audit extended to the new safeguards.
- **Fast:** the budget table at 1,000, 10,000, 100,000 and one million items, per stage, on SQLite and Postgres.
- **Better than telling the model:** the three-way demonstration (F9) on a seeded set of confidential facts: no instruction, an instruction, enforcement. It reports the leak rate, the answer rate on permitted questions and the time to the first token.
- **On small models first:** the same demonstration up a ladder, from the 4-billion-parameter local model to larger local models, then the hosted roster inside the spend cap (F6).
- **Labels:** the labeller's precision and recall on a hand-labelled corpus, and a check that it never lowered a label.
- **On live models at pilot size:** H1 and H4, as registered.

The demonstration, the latency arm and the labeller arm are proposals in `docs/research/preregistration.md` until the lead registers them (AGENTS.md, "What not to do").

## 12. The thirty cards, in order

| Phase | Cards | What the phase delivers |
|---|---|---|
| 0. Baseline | GV1 the guard call; GV2 the latency harness and the budget rewritten | One call to measure, and its first numbers |
| 1. Fast | GV3 indexed projection; GV4 principal snapshot; GV5 text index in the plane; GV6 batched commit; GV7 the deadline; GV8 timing parity | The service level met, with the deadline |
| 2. Sensitive | GV9 sensitivity on items (schema); GV10 clearance in policy, invariant 12; GV11 deterministic labellers; GV12 the local model labeller; GV13 the label review queue | Sensitive content guarded, labels one-sided |
| 3. Shown | GV14 the three-way demonstration; GV15 the model ladder; GV16 ask a team; GV17 the sentence gate | The feedback's proof, and the team product, in text |
| 4. Scales | GV18 log segments; GV19 snapshots; GV20 object-store archive and adapter; GV21 the cloud database run; GV22 load and soak | Cloud storage and a log that grows |
| 5. Operable | GV23 guard observability; GV24 the Govern console; GV25 the fail-closed audit; GV26 the threat model and the red-team rerun | A product an organisation can run |
| 6. Voice | GV27 the local speech loop; GV28 the spoken demonstration | Voice after text |
| 7. Evidence | GV29 the pre-registration proposals; GV30 the README, the deck, positioning and the claims ledger | The record brought into line |

Phases 0 and 1 come first because every later claim is timed. Phase 2's schema card lands alone. Phase 3 needs phases 1 and 2. Phases 4 and 5 run beside phase 3. Phase 6 waits for phase 3.

## 13. What freezes, and what is left out

Twin as a product and Distill take no new cards. Their code, tests and invariants stay; the delegation invariant, erasure and the keys are governance and stay in work. Model-based lints stay in the runner; the labeller reuses their machinery. Left out: acting for a person, meeting capture, a voice or likeness clone, dense retrieval that cannot be explained.

## 14. What the lead should know

Decided by the session and recorded in ADR 0072, each of which the lead may overturn: Govern is the product; code decides and a model only tightens; the deadline rule; the four existing sensitivity levels; fail closed; Twin and Distill frozen.

Left to the lead:

1. The service level of section 3. It replaces the budget card X15 proposed.
2. The pre-registration: whether H3 and H5 leave the pilots, which would cut the planned spend from 226.54 to 100.27 dollars with H2 out too, or 126.93 with H2 kept, and whether the three proposed arms are registered.
3. Gate D, which today asks for both profiles in daily use.
4. Whether voice is required for the thesis or a stretch.
5. A cloud account for cards GV20 and GV21: a managed Postgres and a bucket. Everything else runs with no network.
6. What the feedback meant by "50 ms": this plan budgets the guard's own added time, not the model's time to its first word.

Answered by the lead later on 2026-12-13, after this list was written. Item 2 is closed: H3 and H5 stay in the pilots; the pilots move to seven open-weight models with a new judge and a ceiling of 150 dollars for all live runs (card PC11); and the live runs are the project's last stage, after this plan's build. The arms the paper needs beyond the pilots are in `docs/research/evaluation-plan.md`, which a later card registers. In the pilots nothing runs locally or on a free endpoint; this plan's local route (the demonstration's development and continuous-integration runs, the labeller, the assistant) is unchanged, and the tables the paper prints come from the hosted roster. Items 1, 3, 4, 5 and 6 stay open.

## 15. How the cards are worked

As the Twin cards were: one card per pull request into `post-dogfood`, a builder, an independent review, a fix pass, the local gates, a log entry for every step and every failure. At most six agents at once.
