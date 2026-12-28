# ADR 0072: Govern is the real-time memory guardrail for team AI

Status: accepted, 2026-12-13, by the orchestrating session under the lead's instruction of 2026-12-03 and the lead's words of 2026-12-13; the lead may overturn it
Deciders: drafted and accepted by the orchestrating session under the lead's delegation, from the project's feedback meeting and the plan written the same day (`docs/tasks/govern-plan.md`)
Supersedes: nothing. It builds on ADR 0003 (the log is the source of truth), ADR 0006 (typed policy, one pure evaluator), ADR 0009 (every returned item explained), ADR 0024 (the Db backends), ADR 0034 (a governed change as a new version in place), ADR 0038 (the hash chain and its checkpoints), ADR 0040 (trust floors), ADR 0047 (a read reveals no more than a read), ADR 0051 (crypto-shredded erasure), ADR 0054 (the pilots) and ADR 0060 (the MCP agent profile). It changes the text of no earlier record; each card that needs an amendment writes it (Consequences).

## Context

The project's feedback meeting asked for a narrower and deeper product. Its notes, given to the session on 2026-12-13, are thirteen requirements:

| | What the feedback asked |
|---|---|
| F1 | A deeper scope, a niche, said more than once by a supervisor |
| F2 | Focus on a guardrails agent |
| F3 | Do not reveal sensitive information |
| F4 | Under 50 ms; the customer would trade accuracy for latency; a supervisor asked for balance |
| F5 | Real-time processing: a sentence generated as fast as possible |
| F6 | Test on a small model and scale up |
| F7 | Guardrails before generation |
| F8 | Test on text, then on voice |
| F9 | A proof of concept on both cases: with instructions it fails, without instructions it fails |
| F10 | Test storage on cloud |
| F11 | Handle the logs growing at a bigger scale, for example by compression |
| F12 | A local AI route |
| F13 | Team AI as a way of communicating inside an organisation, from an attendee |

The lead then wrote, on 2026-12-13: "i want to incorporate these notes into what we already do with govern and make it a bigger better product than both what exists and what's proposed", and "think like a senior ai engineer at a faang company and cover all possible angles in the overhaul".

What Govern is today, from the repository: the read filter by scope and grant, with 0 leaks in 9,530 probes on a fixture workspace (`research/results/h1-leakage.json`); secrets and personal data held at the write gate, with no label on what is merely confidential; a read whose p99 is 63.4 ms at 1,000 items and 203.4 ms at 10,000 on the fake adapter, missing card X15's proposed budget because every call reads whole tables (`research/results/h2-perf-budget.json`, `docs/architecture.md`, "Latency budget"); a log tested to 20,000 events and never archived; no real-time path and no voice. The plan, `docs/tasks/govern-plan.md`, sets out the design; this record states its decisions.

## Decision

1. **Govern is the product.** Govern is the real-time memory guardrail for team AI. A team's assistant answers from shared memory; before the model generates a word, Govern decides in code what this asker may be told, inside a stated latency budget, and records why. It runs with no key and no network on a local model, or over a cloud database, with the same decisions. Twin and Distill are kept as code and as governance, not as products that take new features (decision 15).

2. **Code decides.** No model is called on the guard path. AGENTS.md rule 4 stands: `packages/core` calls no model, and a model on the path could neither meet a 50 ms budget nor be replayed.

3. **A model may only tighten.** A model may propose a higher sensitivity for an item, off the guard path, as a runner job. It never lowers one and never admits a read. A wrong label then costs recall, never confidentiality.

4. **The deadline gives up recall, never confidentiality.** Under time pressure the guard returns fewer items. It never skips a check: reach, grants, clearance, status, ttl and validity are exact at any deadline, and only ranking stops early. What a call returns under a deadline is a subset of what the same call returns with none, and the cut is recorded.

5. **Fail closed.** A store that is down, a log that is locked, a cache that is stale, an index that is missing or a deadline that has passed gives an empty context and a recorded reason, never an ungoverned read.

6. **No decision without its record.** A context is released only after its read event has committed. Batching may amortise the commit; it may not skip it.

7. **Every cache is derived from the log.** A snapshot, an index or a counter is keyed by the log's head (its last seq, and the chain's head where the handle keeps the chain, ADR 0038), or by the last event that can change what it holds, and can be rebuilt from events alone, as ADR 0003 asks of every projection. Every read appends a read event (`packages/core/src/plane/read.ts`), so a cache of what an actor can reach is keyed by the last event that changes reach, not by every read.

8. **The registered bytes hold.** Every new behaviour is an option absent in the three registered presets, or leaves their decisions byte for byte the same. Each card says which, replays every config in the Makefile's `RUNNER_FIXTURES` with zero cassette misses and reruns `make bench BENCH=gatemem`.

9. **The MCP is the main surface.** Every capability is a tool of the agent profile, with a surface test and a tested skill example. The guard's tools form their own toolset with its own description budget, written by card GV1 as an amendment to ADR 0060.

10. **One schema change per pull request.** AGENTS.md rule 5 stands. The item's sensitivity is a persisted field, so card GV9 bumps `schema_version` and adds a migration, and carries nothing else but the policy block the later cards read, absent and refused until built. Because the policy document shares `SCHEMA_VERSION` and conditions C3 and C4 hash it into their prompts (ADR 0002, decision D2), the bump must move no registered cassette key: card GV9 gives the policy document a version of its own, held at 1, and shows the C3 and C4 policy text and the presets' sha256 unchanged, in an amendment to ADR 0002. Nor may the migration rewrite a stored body, as migration 4 did for version 1: the hash chain commits to stored bodies and starts after the migrations that rewrote them (ADR 0038, decision 6), so records written at version 1 stay as written and are read as version 1 with no label.

11. **One guard call, five stages.** `Plane.guard`, served as `POST /guard`, the MCP tool `memory_guard` and `engram guard`, takes the asker, the question, a purpose and an optional deadline in milliseconds. It returns the admitted, ranked context with `Plane.read`'s semantics, a decision id (the read event), the time spent in each stage and whether the deadline cut the ranking short (`complete`). The stages and their proposed shares of 50 ms are: resolve (the asker's reach and clearance from a snapshot, 2 ms), fetch (candidates by an index over scope, status, validity and sensitivity, matched by a text index the plane keeps, 15 ms), filter (the pure read decision, unchanged, with the clearance check, 5 ms), rank (relevance, confidence and recency, each explained, stopping at the deadline, 10 ms), record (one event, committed before the context leaves, 8 ms), and 10 ms of margin. Core reads no clock (AGENTS.md rules 4 and 6, `scripts/test/core-determinism-rule.test.ts`), so the stage timer and the deadline's clock are injected at the boundary, as `newId` is. The guard's time and counts depend only on what the asker can reach and is cleared for: hidden items are never touched.

12. **Sensitivity reuses the four levels the schema names.** An item carries one of `public`, `normal`, `private` and `sensitive` (`SensitivityLevel`, `packages/core/src/schema.ts`, the vocabulary card TW11's withholds already use). A policy sets the default for each scope level and class, and a clearance for each reader level and purpose: the highest level that reader and purpose reach. The per-purpose reach is the `purposes.reach` block card TW39 added for card TW20, built by card GV10 together with `purposes.list`; `purposes.forbid` stays refused, naming card TW20. Any source may raise a label: the writer as a person, the deterministic secret, personal-data and identifier packs at write, a local model as a runner job. Only the item's owner acting as a person (source `user`), or a reviewer through the approval queue, may lower one. A label change is a governed act with its event, a new version in place, modelled on ADR 0034's grant change; ADR 0040's shield reads a raise as no change of content, in card GV11's amendment.

13. **A log is archived only under shred.** The log is cut into segments, each sealed by a signed checkpoint, compressed and moved to an archive, and a sealed segment is never rewritten. A log is therefore archived only under `erasure.mode: shred` (ADR 0051), where destroying a person's data key makes their content unreadable in every copy. Under redaction every segment stays live, so ADR 0010's one run-time rewrite still reaches it.

14. **One writer per log, reads only at the head.** A served log has one writer: the server process that holds the log's writer lease, taken at open and enforced on a managed Postgres as on a SQLite file, so a second server on the same log is refused and other clients reach the log through the one that holds it (card GV21). The handles of one machine that share a log without a server keep the cross-handle lock of card E2.6 (ADR 0007's amendment) as today. A read is served only at the log's head, never from a replica or a stale copy, so a revoked grant or an erasure is never honoured late. One log and one operator key per organisation; no query spans two.

15. **Twin as a product and Distill take no new cards.** The Twin and Distill cards not started take no new work under this record. Their code, tests and invariants stay; the delegation invariant, erasure and the keys are governance and stay in work; model-based lints stay in the runner, and the labeller reuses their machinery. Left out: acting for a person, meeting capture, a voice or likeness clone, dense retrieval that cannot be explained.

16. **What is left to the lead**, verbatim from the plan's section 14:

    1. The service level of section 3. It replaces the budget card X15 proposed.
    2. The pre-registration: whether H3 and H5 leave the pilots, which would cut the planned spend from 226.54 to 100.27 dollars with H2 out too, or 126.93 with H2 kept, and whether the three proposed arms are registered.
    3. Gate D, which today asks for both profiles in daily use.
    4. Whether voice is required for the thesis or a stretch.
    5. A cloud account for cards GV20 and GV21: a managed Postgres and a bucket. Everything else runs with no network.
    6. What the feedback meant by "50 ms": this plan budgets the guard's own added time, not the model's time to its first word.

    Item 2 was answered by the lead later the same day and is closed (the plan's section 14, its last paragraph; card PC11): H3 and H5 stay, the roster and the ceiling change, and the live runs are the project's last stage.

## Alternatives considered

- **A model-based guard on the path**, a classifier or a judge model that decides what may be said. Rejected: it cannot meet the latency budget on a local model, it cannot be replayed byte for byte, and it breaks AGENTS.md rule 4. A model is used only where its error is one-sided (decision 3).
- **Output moderation as the primary guard**, checking what the model said instead of what it was given. Rejected as the primary guard: the feedback asks for guardrails before generation (F7), and a model that has read a secret can paraphrase it past any check. Kept as the optional sentence gate (card GV17), off by default, a second line for text that reached the model by a path other than memory, which catches copies and says it does not catch paraphrase.
- **A new sensitivity vocabulary**, for example a numeric scale or classification marks. Rejected: two vocabularies for one idea, beside the four levels the schema already names and card TW11 already uses.
- **Archives under redaction.** Rejected: an erasure under redaction rewrites stored events, so it would have to rewrite sealed, compressed, signed segments in every archive copy, which breaks the seal and cannot reach copies outside the operator's hands.

## Consequences

- The plan is `docs/tasks/govern-plan.md`; its cards are GV1 to GV30 in `docs/tasks/`, in seven phases, listed in `docs/roadmap.md` ("The Govern plan, 2026-12-13"). Each names in its Decision field the amendment its mechanism needs.
- **ADR 0054.** The pilots, their configs and their caps are unchanged. H3 and H5 leaving the pilots, and the three proposed arms (latency, the three-way demonstration on a local model, the labeller), are written by card GV29 as proposals for the lead; nothing is registered by this record.
- **ADRs 0063 and 0065.** Their decisions stand. The Twin cards not started take no new work (decision 15), and the twin's code keeps running under its tests. Card GV10 builds `purposes.list` and `purposes.reach`, which card TW39 added for card TW20; `purposes.forbid` and the no-evaluation rule stay card TW20's.
- **The latency budget of `docs/architecture.md`.** Card X15's proposed budget, never accepted, is replaced by card GV2's proposed service level for the guard call (decision 16, item 1). Card X15's backlog rows (`docs/tasks/backlog.md`, "Follow-ups from card X15") are taken by card GV3.
- **ADR 0038.** Segments, their seals and verification across them change the chain's format: card GV18 writes the amendment and bumps the chain version.
- **ADR 0051.** Unchanged; decision 13 makes shred the condition of an archive, and card GV18 refuses to seal a log under redaction.
- **ADR 0040.** Card GV11 writes the amendment that a raise of a label by a less trusted source is no change of content the shield guards.
- **ADR 0002.** Card GV9 writes the amendment that gives the policy document its own version (decision 10).
- **ADR 0060.** Card GV1 writes the amendment that adds the guard's toolset and its budget.
- **ADR 0053.** Card GV13 writes the amendment that puts disputed and proposed labels in the approval queue.
- **ADR 0041.** Card GV10 exports clearance to Cedar or refuses it, by its own decision entry.
- **AGENTS.md.** The speech runtime of card GV27 is reached only from its own package, as node-llama-cpp is from `packages/model`; the card adds the line and the biome rule.
- `docs/decisions/consistency.md` gains the pairs this record forms with earlier ones (rows G49, R17 to R19, E12, E13, L9 to L11, P11, W6, O9, O10, C9, Q6, S25 to S27, N21, V5, V6, D9 and M10).
- Changing a decision here needs a new ADR that supersedes this one and a `decision` log entry.

## Amendment (2026-12-28, card GV67): the text index is the product's default

Decision 11's guard returns the ranked context "with `Plane.read`'s semantics", and card GV5 left the text index of its fetch stage opt-in. A walk through the merged product and a run of card GV2's table showed what that cost: over a files store a question in a sentence found nothing, since the store asks for every word of it, and without a store the match read everything the asker reaches. It is decided:

- **The shared opener builds every product surface's plane on the text index**: `engram guard`, `engram serve`, `engram mcp`'s agent profile, the in-process CLI and terminal interface, the gateway (already so, ADR 0074 decision 9) and the pi package. `--retrieval store` asks the store as before; `--retrieval index` still names the default.
- **The default is the opener's and not the plane's.** `createPlane` and `workspaceOf` are unset as before, so the runner, the benchmarks, conditions C2 to C6 and every registered config, which build their own planes, move by no byte. Condition C7's tools (`--tools c7`), which hold no guard, name the store.
- **`Plane.read` keeps its match**, since the registered conditions and two benchmarks over `POST /read` call it. A surface says of an empty read of several words that a store wants every word, from the query's text alone, so it says the same to someone who may not read the memory. A read that finds by the index is a later card's: it needs an option of its own, a stated cut and a count of what was filtered.
- **View as matches as the guard it describes**, since it answers what that guard would be given, but without that guard's fetch limit, which the viewer's own matches could fill.
- **A log needs nothing of its user.** One from before the index has it made by its migrations, and one whose first or last item it lacks has it made again, once, when a surface opens it, which says so. A log is left so by a change made outside Engram, by a restore without the index, or by an older Engram that keeps none writing to it. A gap between the first and last items is not looked for at open: `engram doctor` finds it and `engram log rebuild` repairs it.

What it costs: a part of a word no longer matches a guard's question ("renew" does not find "renewal"), nor does a common word alone, and Mem0's search by meaning, which no surface opens, would not be asked.

## Sources

- `docs/tasks/govern-plan.md`
- `research/results/h1-leakage.json`, `research/results/h2-perf-budget.json`, `research/results/h1-redteam.json`
- `docs/architecture.md`, "Latency budget"; `docs/tasks/backlog.md`, "Follow-ups from card X15 (2026-11-21)"
- `docs/log/2026-12-13-gv-plan-decision-adr-0072-accepted.md`
