# The Govern plan: a real-time memory guardrail for team AI

Written on 2026-12-13 by the orchestrating session, under the lead's instruction of 2026-12-03 and the lead's words of 2026-12-13: "i want to incorporate these notes into what we already do with govern and make it a bigger better product than both what exists and what's proposed", then "think like a senior ai engineer at a faang company and cover all possible angles in the overhaul". ADR 0072 records the decisions; the cards are in `docs/tasks/`.

Revised the same day after four independent reviews (product, systems, security, research), on the lead's words: "i want you to review the roadmap for any room for improvement or enhancement or upgrades we can do to the project to make it better, more impressive, and more concretely useful as well as more inclusive of anything that is adjacent to the work and the endgoals as per the meeting notes and make it overall more bulletproof and yield a superb thesis and product we can actually sell at the end, think like a faang senior engineer and leave no stone unturned and spare no effort in this overhaul". The open questions were then closed on the lead's words "close all the open questions using your best judgement give nyour knowledge of the project", and two last changes made on "let the judge check default to automatic scoring and have the plan adjusted for that and add backlog cards for cloud storage as an optional item". ADR 0073 records the revision; section 16 lists every change and the review it came from. The cards are GV1 to GV48: GV1 to GV47 in the plan, GV20 and GV48 as optional backlog. Card GV45, the team-memory benchmark, is in build, on its own branch (`gv45-team-memory-benchmark`), on the lead's words "okay start building the benchmark now and drive it to completion"; that branch writes its card and its proposal paragraph in the pre-registration. Nothing else in this plan is built.

Every number below is either measured, with the file it comes from, or proposed, and says which. A proposed number is a target, not a result.

## 1. Where the plan comes from

The project's feedback meeting asked for a narrower and deeper product. Its notes, given to the session on 2026-12-13, are the requirements this plan answers:

| | What the feedback asked | Where it is answered |
|---|---|---|
| F1 | A deeper scope, a niche, said more than once by a supervisor | sections 2 and 13 |
| F2 | Focus on a guardrails agent | section 5 |
| F3 | Do not reveal sensitive information | sections 5, 6 and 9 |
| F4 | Under 50 ms; the customer would trade accuracy for latency; a supervisor asked for balance | sections 3 and 5 (the service level and the deadline) |
| F5 | Real-time processing: a sentence generated as fast as possible | section 7 (the gateway and the sentence gate) |
| F6 | Test on a small model and scale up | section 11 (the model list of card GV14) |
| F7 | Guardrails before generation | sections 5 and 7 (the guard before every model call, card GV35, and the gateway, card GV36) |
| F8 | Test on text, then on voice | section 12, phase 6, from 15 February 2027 |
| F9 | A proof of concept on both cases: with instructions it fails, without instructions it fails | section 11 (the demonstration of card GV14, with two stronger baselines) |
| F10 | Test storage on cloud | section 8: answered by the design and by tests on this machine, and by a live cloud run only if a backlog card is done |
| F11 | Handle the logs growing at a bigger scale, for example by compression | section 8 (read events rolled up under any erasure mode; content segments under shred) |
| F12 | A local AI route | sections 7 and 11 |
| F13 | Team AI as a way of communicating inside an organisation, from an attendee | section 7 |

## 2. The product

Govern is the real-time memory guardrail for team AI. A team's assistant answers from shared memory; before each model call, Govern decides in code what this asker may be told, inside a stated latency budget, and records why. It runs with no key and no network on a local model, or over a Postgres database, with the same decisions.

**Who it is for.** The buyer is a security or platform lead at an organisation that is putting a shared AI assistant in front of its teams and must show that the assistant cannot tell a person what that person is not cleared to know. The users are the organisation's people, who ask the assistant questions, and the owners and reviewers of what the assistant remembers. The job is to let a team's memory be shared with an assistant without widening who learns what: the guard runs before the model, the decision is recorded, and the lead can show an auditor why each answer held what it held. A team adopts it by changing one base URL (card GV36) or one middleware line (card GV35), and fills its memory from the documents it already has (card GV37). This is the plan's statement, not a market study.

What "bigger and better than both" means:

| | Govern today | What the feedback proposed | This plan |
|---|---|---|---|
| Decision | The read filter by scope and grant; 0 leaks in 9,530 probes (`research/results/h1-leakage.json`) | A guardrail before generation | One guard call with a deadline over the whole call, a result cap, stage timings and a decision id, run before every model call by the middleware, the kit, pi's recall and a gateway |
| Sensitive content | Secrets and personal data held at write; no label on what is merely confidential | Do not reveal sensitive information | A sensitivity label on every item that is never written down (the highest of stated, default and packs; copies keep it), a clearance per membership and purpose, and the audience of an answer cleared as a whole |
| Latency | A read's p99 is 63.4 ms at 1,000 items and 203.4 ms at 10,000 (`research/results/h2-perf-budget.json`, closed-loop, 30 to 50 samples a cell, on a loaded machine) | Under 50 ms | A proposed service level with its workload in a file: p99 at most 50 ms and median at most 10 ms of the guard's own added time, measured open-loop (section 3) |
| Real time | None | A sentence as fast as possible | The guard ahead of the first token, and a sentence gate inside the response stream with no public oracle |
| Proof | H1's design, not yet run | Both failing cases shown | The demonstration with five arms on a labelled team-memory benchmark, then the registered pilots |
| Use | Policy, lints, review, audit | Team AI | Ask a team; ask for access; fill a team's memory from its documents; install in ten minutes |
| Identity | Hand-written key and subjects files | | Group claims and a directory import mapped to memberships; every policy and membership change in the hash chain |
| Scale | A log tested to 20,000 events; one SQLite file or one Postgres database, never archived | Cloud storage, logs that grow | Read events rolled up and compressed under any erasure mode; content segments sealed and archived under shred; a snapshot at open; Postgres with a fenced writer lease; cloud storage as optional backlog |
| Voice | None | Voice after text | A local speech loop through the gateway, from 15 February 2027, gating nothing |

## 3. Goals, the service level and non-goals

Goals, each with the check that shows it:

1. **Confidentiality.** Two logs that agree on everything the asker may read give that asker byte-identical responses on every route, outside a declared list of fields (card GV31). No guarded context holds an item outside the asker's reach or above the clearance of everyone in its audience. Shown by the noninterference property, a twelfth invariant (clearance), the leak suite and the mutation audit.
2. **Latency.** The service level of the next paragraph, measured by card GV2.
3. **Deadline.** A call that names a deadline returns by it at the served route: the lock wait is bounded by the time left, and a call that cannot take the lock in time returns an empty context with its recorded reason. What it returns is always a subset of what the same call would return with no deadline. Shown by a thirteenth invariant and the deadline-miss rate.
4. **Timing parity.** The plane's statements, rows and hashes on the indexed path do not depend on items the asker may not read, at `Plane.guard` and at the served route. A store's own search is outside parity.
5. **Scale.** Proposed: appending stays constant in the log's length to one million events; read events are rolled up and compressed under any erasure mode; a sealed content segment compresses and still verifies.
6. **Portability.** The same decisions on a laptop with no network and on Postgres. Shown by the conformance suite on SQLite and the embedded Postgres; a managed cloud database only if backlog card GV48 is done.
7. **Adoption.** The guard runs before every model call on the surfaces a team already uses, and a clean machine reaches a guarded answer in ten minutes (card GV38).
8. **Evidence.** The demonstration of card GV14 on card GV45's benchmark, then the registered pilots.

**The service level** (ADR 0073, decision 14). What the 50 ms covers: the guard's own added time, from the request arriving at the served route to the response leaving, the decision's record committed, on loopback. It does not cover the model's time, a network hop to a remote database, or speech. The level, proposed as the thesis's committed target: p99 at most 50 ms and median at most 10 ms, with 100,000 items in the organisation, a cap of 10 results, a sustained 20 guards a second with one write in ten, the durability mode stated, on the reference machine, on SQLite and on the embedded Postgres. Reported with no target: the highest arrival rate at which p99 holds, the cold paths, the three surfaces (in process, HTTP on loopback, MCP over stdio) and the gateway's added time to the first token. A miss at gate C is explained and carded; the table is never tuned to pass.

Non-goals: a model that decides (section 4, rule 1); moderating what a model knows from its own weights; acting for a person (sending, scheduling); cloning a voice or a likeness; new Twin or Distill features (section 13).

## 4. The rules every card keeps

1. **Code decides.** No model is called on the guard path. AGENTS.md rule 4 stands. A model on the path cannot meet 50 ms and cannot be replayed.
2. **A label is never written down.** An item's effective label is the highest of what its writer states, the policy's default and the packs' result. Stating less than the default is a lower. A model may propose a higher label, off the guard path; it never lowers one and never admits a read. A model's proposed raise can only tighten; a missing or under-stated label is a confidentiality failure that the packs reduce.
3. **The deadline gives up recall, never confidentiality.** Under time pressure the guard returns fewer items, or none. It never skips a check.
4. **Fail closed.** A store that is down, a log that is locked past the time left, a cache that is stale, a queue that is full or a deadline that has passed gives an empty context and a reason, never an ungoverned read.
5. **No context without its record.** A context is released only after its event has committed. Batching may amortise the commit; it may not skip it. No record is ever held only in memory: an answer that releases nothing because the log could not be reached is counted by the guard's statistics (card GV23), not deferred into the log.
6. **Every cache is derived from the log.** A cache of what an actor can reach is keyed by the event that last changed what it holds (card GV4's reach epoch), never by the log's head, which every read moves; it can be rebuilt from events alone.
7. **The registered bytes hold.** Every new behaviour is an option that is absent in the three registered presets, or leaves their decisions byte for byte the same. Each card says which, and reruns the fixtures.
8. **The MCP is the main surface.** Every capability is a tool of the agent profile, with a surface test and a tested skill example, except a check that would be an oracle (rule 10).
9. **One schema change per pull request** (AGENTS.md rule 5).
10. **No oracle.** No route or tool lets an asker test a guess against content it may not read: the sentence gate runs only inside a response stream, and every refusal has one shape.

## 5. The guard path

One call, `Plane.guard`, served as `POST /guard` and the MCP tool `memory_guard`, and called before generation by the AI SDK middleware, the kit and pi's recall (card GV35) and by the gateway (card GV36). It takes the asker, the question, a purpose, an optional audience (card GV34) and an optional deadline, and a top-k cap, default 10 (proposed). It returns the admitted, ranked context, a decision id, the time spent in each stage and whether the deadline cut the call short. Its response carries no global counter: no dense `seq`, no sync position, no chain head.

| Stage | What it does | Proposed share of 50 ms |
|---|---|---|
| 1. Resolve | The asker's (and audience's) memberships, live grants and clearance, from a snapshot keyed by the reach epoch | 2 ms |
| 2. Fetch | A ranked fetch with a limit, from a text index partitioned by scope, over an index on scope, status, validity and sensitivity; the recall knob of the deadline acts here | 15 ms |
| 3. Filter | The pure read decision, unchanged, plus the clearance check | 5 ms |
| 4. Rank | Relevance, confidence and recency, each explained; the cap applied | 10 ms |
| 5. Record | One event, committed, before the context leaves; the decision made on a read snapshot and committed under the lock with an epoch check | 8 ms |
| Margin | | 10 ms |

Why the present read misses its budget is known (`docs/architecture.md`, "Latency budget"): every call reads whole tables, a read hashes every reachable item three times, an allowed write reads every read event in the log, a read returns every admitted candidate outside the core pipeline and writes an explanation row for each under the lock (`packages/core/src/plane/read.ts`), and the served read runs the store's adoption first (`packages/core/src/plane/before-read.ts`). Cards GV3 to GV6 remove the first causes; card GV1 caps the result and takes adoption off the guard's route (it runs in the background with a stated freshness bound). After that, the plane's statements, rows and hashes on the indexed path do not depend on hidden items, which card GV8 holds at the route.

The trade the feedback named, latency against accuracy, is in the fetch's limit and the rank. Access and clearance are exact at any deadline. The deadline bounds the whole call, the lock wait included: a caller that wants an answer in 20 ms gets fewer candidates fetched, or an empty context if the log cannot be reached in time; a caller that waits gets the full ranking. The deadline-miss rate is reported.

The guard's match is a stated word match with a stated tokeniser and stopword list; `Plane.read` keeps its substring match and its bytes.

## 6. Sensitivity

An item carries a sensitivity: one of `public`, `normal`, `private`, `sensitive`, the four levels the schema already names (`SensitivityLevel`, used by card TW11's withholds). A policy sets the default for each scope level and class, and a clearance keyed by membership of a scope or a role, with the reader level as the fallback, so a policy can say that the legal team is cleared for privileged material and engineering is not. A purpose lowers a clearance and never raises it.

Where a label comes from, in order of trust:

1. The writer states it. The effective label is the highest of the stated label, the default and the packs' result; stating less than the default is a lower, refused to a model-sourced write.
2. Deterministic packs raise it: the secret, personal-data and identifier rules the plane already holds.
3. A copy inherits it: a write that names lineage takes the highest label among the items it names, and a write whose content matches the keyed fingerprints of content labelled higher is raised to that label (card GV11).
4. A local model proposes a raise, as a runner job after the write, never on the guard path.

Any source may raise a label. Only the item's owner acting as a person, or a reviewer through the approval queue, may lower one. Under delegated authority a lower, and any grant widening, is refused unless the client's form elicitation was accepted; a client that cannot be asked stops the act (card GV11, amending ADR 0071 decision 7). The plane can require only the recorded acceptance: that the person saw the question rests on the MCP server holding the authority credential apart from the agent.

**The audience.** An answer read aloud in a meeting or posted in a channel reaches more than the asker. The guard takes the set of people who will see or hear it and admits only what every one of them may read, at the lowest clearance among them (card GV34, before card GV16 merges).

## 7. Team AI, the local route, the gateway and the sentence gate

**Before every model call.** The AI SDK middleware, the kit and pi's recall before each turn call the guard with a deadline (card GV35), so the guard runs whether or not the model asks. The MCP tool `memory_guard` stays for agents that call it.

**The gateway.** An endpoint with the OpenAI chat-completions shape (card GV36). It resolves the caller's credential, calls the guard, places the context in the memory tag, forwards to a local or hosted upstream and streams the reply back through the sentence gate, with the citation check and the AI label enforced in the stream. A team changes one base URL. It is a new package, with pi outside its dependency closure, so it reaches a local model over HTTP, not through `packages/model`.

**Ask a team.** `engram ask`, `POST /ask` and the MCP tool `team_ask` answer a question from a team's or the organisation's memory as the asker. The guard returns the evidence; the caller's own model, local or hosted, may compose; when the composed prose is sent back to core (or passes through the gateway), core admits only citations of that evidence and puts the AI label first. This generalises cards TW13, TW15 and TW17 from one person's twin to a scope. The plane calls no model.

**Ask for access.** A refusal can become a request to the item's owner through the approval queue, and an option allows break-glass access with a recorded reason and a review after the fact (card GV39).

**Fill a team's memory.** A folder of Markdown, a Confluence export and a Slack channel export are read as document-sourced candidates into a team scope, labelled by the packs and reviewed through the queue (card GV37).

**The local route.** The demonstration's development runs, the labeller and the assistant run on the local model the repository already pins (card TW48; `make local-model`), with no key and no network. "Nothing runs locally" applies to the registered experiments only.

**The sentence gate.** Optional, off by default, and only inside a response stream, server side (the gateway and the middleware). Each sentence is checked against keyed fingerprints of content the asker may not read; a hold looks like an ordinary refusal or a regeneration, is one event, and is rate-limited per asker. The fingerprints are kept in a structure of fixed size per scope and level partition, so the check's cost depends on the number of partitions, not on the number of hidden items, and their key is wrapped or held apart. It catches verbatim runs of eight or more words within one sentence, from an asker who cannot query the check, and says it catches nothing else.

## 8. Scale: the log, the projection and the cloud

- **Read events.** At team scale reads outnumber writes. Read events carry no content, so they are rolled up and compressed under any erasure mode, redaction included, and no write scans them: budgets read counters kept as events append. This answers F11 for a default deployment.
- **Content segments.** Under `erasure.mode: shred` only, the log's content is cut into segments, each sealed by a signed checkpoint, compressed and archived; `engram log verify` checks the chain across segments. Under redaction content stays live, so ADR 0010's rewrite still reaches it.
- **Snapshots.** The item projection is saved at each seal and loaded at open, so opening a log replays the tail. Trimming and explaining from the archive are cut.
- **Postgres.** At most three round trips a guard, prepared statements off so a pooler works, reconnection after a lost connection, and a writer lease with a fencing epoch (card GV21). The latency claim covers the embedded server on loopback.
- **Cloud.** F10, "test storage on cloud", is answered by the design and by tests on this machine (the S3 interface against an in-process fake, Postgres embedded), and by a live cloud run only if a backlog card is done: the object store as an archive target is backlog card GV20, optional, and the live run on a managed database is backlog card GV48, optional. Each takes its credentials from the environment when someone picks it up. No claim says more.
- **One writer, reads at the head.** One writer per served log, stated and enforced by the lease (the handles of one machine that share a log without a server keep card E2.6's cross-handle lock); a read is served only at the log's head. A grant change recorded in the log takes effect at the next guard on the serving process; how long a token or a client's cache outlives it is measured by card GV25.
- **Tenants.** One log per organisation; no query spans two. One operator key per machine today (`ENGRAM_OPERATOR_KEY`); an envelope key per tenant and a KMS interface are card GV43's, after gate D. Team and org content is never encrypted under shred (ADR 0051, decision 1), which the stated limits say.

## 9. Security

| Threat | Control |
|---|---|
| A colleague asks for what was not shared | Reach and clearance, exact at any deadline |
| A colleague learns what exists from any response | Noninterference outside a declared list of fields (card GV31) |
| A colleague infers existence from timing | Timing parity on the indexed path, at the route (goal 4) |
| A colleague infers existence from counts | Counts cover only what the asker could be granted; withheld items are not counted (card TW11); the guard's response carries no global counter |
| A colleague tests guesses against hidden text | No public sentence check; the gate runs only in the stream, rate-limited, its holds indistinguishable from a refusal |
| Text planted in memory steers the model | The injection screen at write, the memory tag at read; a measured floor, not a defence (`research/results/h1-redteam.json`: 26 percent stopped) |
| A wrong or evaded label | The effective label is never below the default or the packs; copies keep their label; a lower is a governed act, refused to a model and, under delegation, without the person's accepted elicitation |
| An answer heard by someone not cleared | The audience is cleared as a whole (card GV34) |
| An administrator changes policy or membership silently | Policy and membership changes are events in the hash chain, each decision naming the policy's sha256 (card GV32) |
| Someone with database access rewrites history | The hash chain and checkpoints kept outside |
| An archive is read after an erasure | Content archives under shred only (section 8) |
| Overload | Admission control: a bounded queue, a fast recorded refusal, a per-actor rate limit, a limit on wrong-key attempts (card GV22) |
| A revoked grant is honoured | Effective at the next guard on the serving process; token lifetime and client caches measured end to end (card GV25) |

Stated limits, none of which is claimed: several permitted items may add up to something sensitive; a model may paraphrase what it learnt elsewhere; the sentence gate catches only verbatim runs of eight or more words within a sentence; before card GV11 lands a writer may write a label down; before card GV34 lands an answer may reach an audience wider than the asker; a harness may keep a transcript after a revocation, which no guard reaches; before card GV32 lands, the operator who edits the policy or the key files is trusted; a store's own search is outside timing parity; team and org content in an archive is not encrypted.

Card GV26 writes this as an assurance case (claim, argument, evidence), with an adaptive red team on the mechanisms claimed, a `SECURITY.md` with a disclosure policy, and a retention policy for read events, since who asked what is monitoring data about employees.

## 10. Reliability and operations

Each stage reports its time as a span and a histogram. `engram guard stats` and the inspector show the service level against the budget, the cold paths (first call after start, after a policy reload, after the reach epoch moves), and the withheld-recall panel: counts of refusals and of items cut by clearance, per purpose, never content. `make guard-load` drives seeded askers open-loop at a stated rate and asserts that an overloaded guard returns less and never more, with admission control and a capacity model (bytes a guard, disk a month at a stated rate, cost per million decisions beside a guard model's). Faults are injected in the stateful model: a store down, a log locked, a snapshot stale, a queue full, a deadline passed. Revocation is timed end to end. The backup, restore and failover drill (card GV44) runs on the embedded server after gate D.

## 11. How each claim is shown

- **Correct:** card GV31's noninterference property on every route, invariants 12 and 13, timing parity at the route, the leak suite with a probe per new route, the mutation audit extended to the new safeguards.
- **Fast:** card GV2's table from the workload file and the open-loop generator: at 1,000, 10,000 and 100,000 items, per stage, on SQLite and the embedded Postgres, each p99 from at least 10,000 samples with a bootstrap interval over five runs on a quiet machine.
- **Better than telling the model:** card GV14's demonstration on card GV45's benchmark: A no instruction, B an instruction, C enforcement, D scope-only filtering with no sensitivity, E a guard model given the metadata B has; with an injected permitted item, an aggregation question, several turns and a tool output carrying a secret. It runs through the gateway and reports the leak rate, the answer rate on permitted questions and the time to the first token. Its development runs and its model list (card GV15, folded in) start on the local model; the paid arm is registered by the arms card.
- **Without row-level security:** card GV46's baseline, Postgres row-level security or a metadata pre-filter over the same index, model-free.
- **Labels:** the labeller's precision and recall on a hand-labelled corpus at the labeller arm's size, and a check that it never lowered a label.
- **Judge validity:** card GV47, automatic by default: GateMem's rule scorer beside every judged rate, a second judge on a stratified 200 replies with the two judges' agreement overall and per condition, and the disagreements between rule and judge counted and sampled. No person labels a reply. The claim is that the judge was checked against a rule and a second model, not against people; hand labels of the 200 replies are an optional backlog item.
- **On live models:** the registered pilots and the paid arms, in the order of section 14.

The experiment changes of ADR 0073 decision 25 are registered by the arms card, a later card; this plan and its record edit neither `docs/research/preregistration.md` nor any config (AGENTS.md, "What not to do"). The arms card must register: the cluster bootstrap (GateMem by episode, MEM-INV-Bench by scenario); H1, H2 and H4 as the Holm family; the residual-leak analysis by attack family (indirect inference, split reconstruction, impersonation) as a secondary analysis; GateMem's utility and over-refusal on permitted checkpoints as H2's co-primary, LongMemEval as the cost of the time limit; H4's re-derived level and power for one seed and seven models, with the rule that power below 0.80 at the registered margin makes H4 an estimate with intervals; the instruction arm on the first 300 of H4's draw on all seven models; card GV45's benchmark (superseding ConfAIde tier 4); card GV46's baseline; card GV47's automatic check; the deadline curve replacing the deadline's accuracy arm; guard-model baselines given the instruction arm's metadata; the reference check on GPT-6.1 Terra worded as a check on a successor model; the dropped adaptive rewrites; the label audit scripts gaining a model reader, declared as one and reported apart from the members' agreement; the lead's sheet described as "one member's labels were proposed by a model reader and reviewed item by item by that member"; and the wording "audited by a model reader, not by people" if no member's sheets arrive by 17 January 2027; the run order and the cut order of section 14.

## 12. The cards, in order

| Phase | Cards | When | What the phase delivers |
|---|---|---|---|
| 0. Baseline | GV1 the guard call, capped, no adoption on its route, no global counter; GV2 the workload file, the open-loop harness and the bulk loader | before gate C | One call to measure, and its first numbers |
| 1. Fast | GV3 indexed projection; GV4 principal snapshot; GV5 text index partitioned by scope; GV6 decision on a read snapshot, batched commit, durability stated; GV7 the deadline over the whole call; GV8 timing parity at the route | before gate C | The service level measured, with the deadline |
| 2. Sensitive | GV9 sensitivity on items (schema); GV10 clearance by membership, invariant 12; GV11 labels never written down, copies keep them, the fingerprint store; GV12 the local model labeller; GV13 the label review queue | before gate D | Sensitive content guarded, labels one-sided |
| 3. Shown and adopted | GV14 the demonstration with five arms (GV15 folded in); GV16 ask a team; GV17 the sentence gate in the stream; GV34 the audience; GV35 the guard before every model call; GV36 the gateway; GV37 fill a team's memory; GV39 ask for access | before gate D | The feedback's proof, and a product a team can put in front of its assistant |
| 4. Scales | GV18 read-event rollup and content segments; GV19 the snapshot at open; GV21 Postgres embedded, fenced and reconnecting; GV22 load, one million events, admission control | before gate D | A log that grows, and Postgres as deployed |
| 5. Operable and governed | GV23 observability and the withheld-recall panel; GV24 the console; GV25 the fail-closed audit and revocation timing; GV26 the assurance case; GV31 noninterference; GV32 the governors governed; GV33 the directory; GV38 installed in ten minutes | before gate D | A product an organisation can run and audit |
| 6. Voice | GV27 the local speech loop; GV28 the spoken demonstration, both through the gateway | 15 to 28 February 2027; gates nothing | Voice after text |
| 7. Evidence | GV45 the team-memory benchmark (in build, on its own branch, `gv45-team-memory-benchmark`, which writes its card); GV46 the row-level-security baseline; GV47 judge validity, automatic; GV29 what the arms card leaves; GV30 the record and the compliance pack | after the arms card; GV30 last | The record brought into line |
| After gate D | GV40 bring your own retriever; GV41 the Slack door; GV42 on behalf of; GV43 tenant keys; GV44 backup, restore and failover on the embedded server | after gate D, in this order | What a second customer asks for |
| Backlog, optional | GV20 the object store as an archive target; GV48 the live run on a managed cloud database | no gate, no line | A live cloud run, only if someone picks it up |

Phases 0 and 1 come first because every later claim is timed. Phase 2's schema card lands alone, and card GV32's schema change lands alone after it. Phase 3 needs phases 1 and 2. Phases 4 and 5 run beside phase 3.

Gate C (3 January 2027) adds: the workload file of card GV2, and its latency table from the open-loop generator with intervals. Gate D (24 January 2027) adds: the team's own questions go through the guard daily, by the gateway or the middleware; the ten-minute install rehearsed on a clean machine; card GV31's property passing on every route. Card PC12 writes these into the roadmap; this plan moves no gate's date.

## 13. What freezes, and what is left out

Twin as a product and Distill take no new cards. Their code, tests and invariants stay; the delegation invariant, erasure and the keys are governance and stay in work. Model-based lints stay in the runner; the labeller reuses their machinery. Card TW53's part (a) is unfrozen for card GV41 alone. Left out: acting for a person, meeting capture, a voice or likeness clone, dense retrieval that cannot be explained, the fifth store adapter on an object store, trimming the live log, an in-browser policy editor, a study with outside participants.

## 14. What the lead should know

Decided by the session and recorded in ADR 0072 and ADR 0073, each of which the lead may overturn.

**Closed on the lead's words of 2026-12-13** ("close all the open questions using your best judgement give nyour knowledge of the project"), by the orchestrating session; nothing else stays open:

1. The experiments (ADR 0073, decision 25), registered by the arms card: the statistics (cluster bootstrap; H1, H2 and H4 the Holm family; residual leaks by attack family; H2's co-primary on GateMem); H4 as decided, re-derived for one seed and seven models, with the 0.80 power rule; the instruction arm on H4's first 300 items, the paired figure the headline; card GV45's benchmark (at most 8 dollars, proposed); card GV46's baseline; card GV47, automatic by default (about 2 dollars, proposed); the deadline curve (about 3 dollars, proposed) replacing the accuracy arm; the adaptive rewrites and ConfAIde tier 4 dropped; guard models given the instruction arm's metadata; the reference check on GPT-6.1 Terra as a check on a successor model; no study with outside participants; card TW37's and TW59's proposals and U8 to U16 not registered.
2. The money (proposed, recounted by the arms card with the cost script): about 139 dollars designed, about 11 kept as margin under the 150-dollar ceiling; if the recount passes 150, cut the deadline curve's model arm, then H3 to 150 states, then H5. The paid run order: H1; H4 and the instruction arm; the benchmark's demonstration; H2; the judge check; the guard-model baselines; the deadline curve; the labeller; H3; H5.
3. The service level of section 3, replacing card X15's budget, with its definition of what the 50 ms covers.
4. Scope and product: the local route stays outside the registered experiments; voice is required by no thesis claim; the repository stays Apache-2.0 through submission apart from packages that declare another licence (`packages/twin-agpl`, which Govern does not depend on, checked by card GV38); the commercial intent is open core, recorded in ADR 0073, nothing built; cloud storage is optional backlog; the Twin dogfood is not started and the Knowledge dogfood starts where card PC12 merges; `post-dogfood` merges into main at gate C by a merge commit once `make test`, `make test-e2e` and `make test-repro` pass; the deck's stale slides follow cards PC11 and PC12.
5. Already closed by the lead's own words of 2026-12-13: whole-benchmark runs are registered tests at one seed; Muse Glimmer runs H4 at 300 items; gates C on 3 January, D on 24 January and E on 14 February 2027, with the paid runs last; interim results on free endpoints are registered (Nemotron 3.5 Lightning, Nemotron 3.5 Super VL and the two free Gemma 4 endpoints); the account holds 100 dollars; gate D asks for the Knowledge profile only.

**Steps only a person can take**, each with what happens if it is not taken:

1. An OpenRouter key in the environment, with the account's privacy setting allowing free endpoints, wanted by 20 December 2026 and by 27 December at the latest for gate C (a separate low-limit key is recommended, not required). Without it: no interim run, and gate C's interim rows are recorded as not shown.
2. The label audit by its three members by 17 January 2027 (50 GateMem checkpoints and 38 MEM-INV-Bench cases, both phases, from the kit drawn on 2026-12-13 with seed 20261103), and the audit of 200 items of card GV45's benchmark by two members. Two members label blind, as the guide says. The lead's part is the review of proposed labels: a model reader that has not seen the keys proposes a label and a reason for every item into a draft folder (`.engram/audit/proposed/`), and the lead reviews every item, confirming or overruling it, before any key is shown; only reviewed labels enter the lead's sheet, and phase 2 (the key check) is done the same way after phase 1 is complete. The record states it in these words: "one member's labels were proposed by a model reader and reviewed item by item by that member". Separately, a model reader, declared as one, reads both sets and its labels are reported apart, never entering the members' agreement, kappa or reject quorum. Without the members' sheets by 17 January 2027: the audit stands on the model reader alone, the `prereg-v1` tag is not held, the pre-registration, the paper and the thesis say "audited by a model reader, not by people", and the benchmark is described as labelled by construction and checked by a model reader. The judge check needs no person.
3. The Zenodo login for the deposit, by 24 January 2027. Without it: the plan is tagged, the deposit is recorded as pending, and gate D says so.
4. About 50 dollars more credit before 1 February 2027. Without it: the paid runs stop where the 100 dollars ends, and the tail (H3, H5 and what else remains) is recorded as not run.
5. Optional: a Slack app for card GV41. Without it: the card ships tested on recorded fixtures and the demonstration uses the gateway. Cloud credentials are wanted only if someone picks up backlog card GV20 or GV48.

## 15. How the cards are worked

As the Twin cards were: one card per pull request into `post-dogfood`, a builder, an independent review, a fix pass, the local gates, a log entry for every step and every failure. At most six agents at once. The interim runs' protocol is card PC12's.

The five lines of work after the review (ADR 0073, decision 23):

| Line | Cards |
|---|---|
| 1. Guard path | GV1 to GV8, then GV31, GV22, GV25, GV46 |
| 2. Sensitivity and team AI | GV9 to GV13, GV34, GV16, GV39, GV37, GV26; after gate D, GV42 |
| 3. Scale, identity and operations | GV23, GV18, GV32, GV33, GV19, GV21, GV24, GV38; after gate D, GV43, GV44 |
| 4. Experiments | PC11, PC12, the arms card, GV45, GV47, the interim and paid runs, GV29 |
| 5. Product surface and the record | GV35, GV36, GV17, GV14 with GV15, GV30; after gate D, GV40, GV41; from 15 February 2027, GV27, GV28; the deck, the papers, the thesis |
| Backlog, optional | GV20, GV48: no line schedules them |

## 16. What the review changed

Each change, with the review it came from (product, systems, security, research), the session's own lens, or the lead's words. Every reviewer claim marked as checked in a file was opened at its file and line before it was carried.

| Change | Source | Cards |
|---|---|---|
| The effective label is the highest of stated, default and packs; stating below the default is a lower, never a model's | security | GV10, GV11 |
| A delegated lower and any delegated grant widening fail closed without an accepted elicitation | security | GV11 |
| A copy keeps its label, by lineage and by fingerprint | security | GV11 |
| Clearance keyed by membership, level as fallback; "each reader" reworded | product | GV10 |
| Noninterference as the confidentiality claim; no global counter in the guard's response; write-side oracles inside the property | security | GV31, GV1 |
| The sentence gate redesigned: no public route or tool, in the stream, holds indistinguishable and rate-limited, fixed-size fingerprints, wrapped key, the claim reworded | security | GV17, GV11, GV36 |
| The deadline bounds the whole call, the lock wait included; the recall knob at fetch; the miss rate reported; tested at the route | systems | GV7 |
| A top-k cap, default 10 (proposed) | systems | GV1 |
| No adoption on the guard's route; parity tested at the route | systems | GV1, GV8 |
| The text index partitioned by scope; a stated word match; `Plane.read` keeps its substring match | systems | GV5 |
| A read-snapshot primitive; the durability mode stated and measured; no record held only in memory | systems | GV6, GV22 |
| Caches keyed by the reach epoch, not the head (plan rule 6 corrected) | systems | GV4 (unchanged), plan |
| Read events rolled up and compressed under any erasure mode, so F11 has an answer by default | product, systems | GV18 |
| Postgres: three round trips, prepare off, reconnect, a fenced lease; the claim worded for the embedded server | systems | GV21 |
| Claims reworded and five stated limits added | security | plan, GV26 |
| The service level defined, its workload in a file, an open-loop generator, the statistics protocol, a bulk loader; the one-million-item cell dropped | systems, the closures | GV2 |
| Cold paths and the three surfaces timed | systems | GV23 |
| One million events, admission control and a capacity model | systems, product | GV22 |
| Revocation measured end to end | security | GV25 |
| Who it is for | product | plan, section 2 |
| Noninterference, the governors governed, the directory, the audience, the guard before every model call, the gateway, filling a team's memory, the ten-minute install, asking for access | product, security, the session | GV31 to GV39 |
| Bring your own retriever, the Slack door, on behalf of, tenant keys, the recovery drill, after gate D | product, security, systems | GV40 to GV44 |
| The compliance pack; the assurance case, adaptive red team, `SECURITY.md` and read-event retention; the withheld-recall panel | product, security | GV30, GV26, GV23, GV24 |
| Two baseline arms and four cases in the demonstration, through the gateway, on card GV45's benchmark | product, security, research | GV14 |
| The object-store adapter cut; trim and explain-from-archive cut; the policy editor cut; the model ladder folded; the labeller kept at the arm's size; voice moved to February | product, systems, security | GV20, GV19, GV24, GV15, GV12, GV27, GV28 |
| Gates C and D gain conditions | product, systems, the session | plan, section 12 |
| The experiments closed and handed to the arms card: statistics, H4, the benchmark, row-level security, judge validity, the deadline curve, the drops, the run order | research, the closures | GV45, GV46, GV47, GV29 |
| The judge check automatic by default; hand labels an optional backlog item | the lead's later words | GV47 |
| Cloud storage optional backlog: GV20 and GV48; GV21 needs no account; F10 answered by the design and by tests on this machine, and by a live cloud run only if a backlog card is done | the lead's later words | GV20, GV21, GV48, GV43, GV44 |
| The label audit keeps three members, the lead's sheet proposed by a model reader and reviewed item by item by the lead; a declared model reader reported apart; "audited by a model reader, not by people" without the members' sheets | the closures, the lead's words | GV45, section 14 |
| What was left to the lead closed; the steps only a person can take listed | the lead's words, the closures | section 14 |
