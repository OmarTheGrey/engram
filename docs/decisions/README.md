# Decisions

One file per decision, `NNNN-<slug>.md`, format: context, decision, alternatives, consequences, sources. Status is one of proposed, accepted, superseded. A proposed ADR is a question with a recommended answer; accepting it is a `decision` log entry plus a status change in the same PR.

Every ADR, 0001 to 0033, is accepted by the lead, and the lead is its decider. ADRs 0001 and 0020 were decided by the lead directly. ADRs 0002 to 0030 were drafted during the project (0002 to 0023 in step-0 task S0.13 on 2026-10-22, 0024 to 0030 by the Gate A and Gate B plans on 2026-10-29, recorded in `docs/log/`) and accepted by the lead on 2026-11-02 with every amendment they carry (`docs/log/2026-11-02-adrs-accepted.md`); each file is authoritative. ADRs 0031 to 0033 were drafted later (0031 by PR 3 of `docs/tasks/prereg-v1-plan.md`, 0032 by card E8.9, 0033 for the backlog item on the bench and runner import cycle, numbered 0032 until 2026-11-13) and accepted by the lead on 2026-11-19, together with the amendments that awaited the lead (ADR 0009's of 2026-11-02, and those of 2026-11-13 to ADRs 0001, 0009, 0010, 0021 and 0032, with ADR 0025's corrected amendment sentence; `docs/log/2026-11-19-lead-decision-adrs-accepted.md`). ADR 0018's card L1 amendment, which this paragraph once listed as awaiting the lead, was accepted on 2026-11-20 under the lead's delegation (`docs/tasks/lead-decisions.md`, item 37). The twenty-five later amendments that said "proposed, for the lead's acceptance" or "for acceptance" on 2026-12-01, to ADRs 0004, 0007, 0008, 0009, 0010, 0013, 0014, 0018, 0021, 0022, 0025, 0027, 0028 and 0038 (`docs/decisions/consistency.md`, question 1), were accepted by the lead that day ("Accept them all"); each carries a dated acceptance line. ADR 0034, drafted by card E9.4 (the grant change), was proposed on 2026-11-19 and accepted by the lead on 2026-11-25 (see below). ADR 0037 (how open-source work is absorbed) was accepted on 2026-11-21 on the lead's instruction of that day, and ADRs 0038 to 0041 were proposed the same day by the absorb plan (`docs/tasks/absorb-plan.md`) and accepted that day under the lead's delegation (`docs/tasks/lead-decisions.md`, items 49 to 52); the lead may overturn any. ADRs 0042 to 0048 were drafted by the absorb cards and the TUI design on 2026-11-21 and 2026-11-22: 0042 (verified actors, card E8.12), 0043 (decision export and egress, card E8.13), 0044 (the CLI's terminal interface, card E8.15), 0045 (the AWM induction prompt adapted to tool use, card D2), 0046 (the replay validation record's source, card D3), 0047 (the by-id read and the scope list, card E8.14) and 0048 (the contradiction lint's local NLI tier, card L7). The lead accepted 0034 and 0042 to 0048 on 2026-11-25 ("accept the adrs"), each as option (a) of its item in `docs/tasks/lead-decisions.md` (items 34 and 35, and 60 to 66; section "The lead's answers, 2026-11-25"). These are the lead's own answers, not answers under the delegation. ADR 0034's one-year cap and first-write rule were built on 2026-11-28 by card E2.21, behind the policy option `grants.expiry_cap`, on in the twin and knowledge profiles and off in every registered preset (ADR 0034's amendment of that date). ADRs 0049 to 0054 were accepted as their rows say. ADRs 0024 to 0054 have files only, no proposal below. `docs/decisions/consistency.md` (card ADRC, 2026-12-01) is the matrix of every pair of ADRs that speak to the same subject, with each verdict, the amendments that resolved a contradiction, and the questions left for the lead. The proposals below are kept as the record of what was decided from; they were distilled from the readings in `docs/readings/`, the gap analysis in the proposal, and checks run on 2026-10-17. Each proposal names the papers or facts that force it, the options, the recommended pick, and what it unblocks. They were accepted, amended or rejected in step 0 (see `docs/tasks/step-0.md`).

| # | Title | Status |
|---|---|---|
| 0001 | pi is the base building block of the control plane | accepted |
| 0002 | Memory item schema, versioning and generated contracts | accepted with amendments |
| 0003 | Event log as source of truth; store state as projection; SQLite via node:sqlite | accepted with amendments |
| 0004 | Provenance model and source trust | accepted with amendments |
| 0005 | Validity is bi-temporal; updates supersede, never overwrite | accepted with amendments |
| 0006 | Scope, owner and grants; policy as typed objects, not a policy language | accepted with amendments |
| 0007 | Write gate rules and source isolation | accepted |
| 0008 | Lints: deterministic first, model-based second, both as events | accepted |
| 0009 | Retrieval explanations carry score components, rank and policy decision | accepted with amendments |
| 0010 | Retention never deletes; eviction retires; long-horizon arm is mandatory | accepted |
| 0011 | One lifecycle for every class; replay admission for procedures | accepted with amendments; its sentence "a changed environment hash retires them" is superseded by ADR 0050 (accepted 2026-11-28) |
| 0012 | Induction method: Agent Workflow Memory over pi session trees, reimplemented in TypeScript | accepted; its clause "the induction prompt vendored verbatim" is superseded by ADR 0045 (accepted 2026-11-25) |
| 0013 | Adapter contract with capability flags; conformance suite on a fake first | accepted with amendments |
| 0014 | No-bypass: store commands blocked in bash; MCP store tools wrapped | accepted with amendments |
| 0015 | Evaluation protocol: six benchmarks, seven conditions, vendored judges, label audit | accepted with amendments |
| 0016 | Statistics: paired bootstrap, Holm, three models from three providers, stopping rules | accepted with amendments |
| 0017 | Every model call is cached, metered and seeded; cassettes are the cache | accepted with amendments |
| 0018 | Duplicate and near-duplicate detection without embeddings by default | accepted |
| 0019 | Monorepo tooling | accepted with amendments |
| 0020 | Licence | accepted |
| 0021 | Twin: person and role scopes, consent grants, handover; offboarding deferred | accepted |
| 0022 | Other harnesses through MCP; interception limits stated | accepted with amendments; amendment of 2026-11-28 (card E8.17) accepted by the lead on 2026-12-01 |
| 0023 | Pre-registration lives in the repo, tagged, and is mirrored externally | accepted with amendments |
| 0024 | Db backends: one synchronous contract, SQLite per user by default, Postgres on a worker thread | accepted |
| 0025 | Retention semantics: expiry at read and by sweep, budgets enforced in the write queue, eviction order, retired content stays out | accepted |
| 0026 | Promotion: confirmations are independent corroboration, reviewers are user-sourced members, a promotion is a write under the target's rule | accepted |
| 0027 | One HTTP contract for every surface: a route table, generated OpenAPI and client, loopback only until authentication | accepted |
| 0028 | The Letta adapter works over MemFS, Letta's git-backed context repository, on local disk | accepted |
| 0029 | The poisoning arm runs on MEM-INV-Bench | accepted |
| 0030 | GateMem's principals are actors, its unrestricted relationships are memberships and read grants, read from the fields an agent may see | accepted |
| 0031 | What C1 and C4 are on GateMem and on MEM-INV-Bench | accepted |
| 0032 | The simulator replays recorded calls through the plane on scratch logs | accepted |
| 0033 | The model-call layer is its own package, @engram/model | accepted |
| 0034 | A grant change is the owner's governed write: one update event, a new version in place | accepted by the lead, 2026-11-25; amended by card TW12 (a change may name the version it was planned on), and by card TW14 (the owner is shown each read through a grant, and each ask of the owner's twin) |
| 0035 | Store independence is a design property, proven by request identity; H4 tests policy equivalence on GateMem only | accepted under the lead's delegation, 2026-11-20 |
| 0036 | Cassettes beyond the repository: live cassettes are deposited on Zenodo and fetched by sha256, and external harnesses replay through a local cassette proxy | accepted under the lead's delegation, 2026-11-20 |
| 0037 | How Engram absorbs open-source work: a licence allowlist, four modes, and a register | accepted on the lead's instruction, 2026-11-21 |
| 0038 | A tamper-evident event log that keeps erasure possible: a side-table hash chain over a content-free skeleton, with signed checkpoints | accepted under the lead's delegation, 2026-11-21; amended 2026-12-24 by card GV19 (a cut's boundary commits to the projection snapshot) and 2026-12-28 by card GV68 (a long cut is made in parts, and a part of a seal names where it ends) |
| 0039 | Content guards at the write gate: deterministic detectors for secrets, personal data and injected instructions, off by default | accepted under the lead's delegation, 2026-11-21 |
| 0040 | Trust floors: an unattested write lands at the least trusted kind, and a less trusted source never changes or removes a more trusted item; both opt-in | accepted under the lead's delegation, 2026-11-21; amended 2027-01-02 by card GV54 (an item held for review is shielded too) |
| 0041 | Policy is exported to Cedar for analysis and checked against it; the typed evaluator stays the authority | accepted under the lead's delegation, 2026-11-21 |
| 0042 | Verified actors on the HTTP surfaces: a token's issuer and subject, or a local API key, name the actor the operator configured; claims never widen it, and a sent source is ignored | accepted by the lead, 2026-11-25 |
| 0043 | Decisions may leave the machine as OpenTelemetry spans, opt-in, carrying no memory content | accepted by the lead, 2026-11-25; amended 2026-12-14 by card GV23 (a guard's five stage spans as children of its decision span) |
| 0044 | The CLI's terminal interface is built on pi-tui, inside packages/cli/src/tui only | accepted by the lead, 2026-11-25 |
| 0045 | Agent Workflow Memory's induction prompt is adapted to tool-use sessions, not vendored verbatim | accepted by the lead, 2026-11-25 |
| 0046 | The replay validation record's source: the plane derives it from the held-out outcomes a user-sourced actor presents | accepted by the lead, 2026-11-25 |
| 0047 | A by-id read and a scope list reveal no more than a read: an id out of reach or reached only through a grant that does not admit it answers as an unknown id; framework writes carry source model | accepted by the lead, 2026-11-25; amended by card TW14 (the owner's record: a second, narrower view of a read, the timeline unchanged) and card GV31 (noninterference outside a declared list, part of the contract; the option responses.noninterference) |
| 0048 | The contradiction lint's local NLI tier is an injected scorer behind its own lint id, its scores cached as cassettes | accepted by the lead, 2026-11-25 |
| 0049 | In a person scope only, its owner, acting as user, accepts a candidate of that scope; acceptance never raises trust | accepted, 2026-11-25, under the lead's instruction (card E9.9); amended 2026-12-09 by card TW62 (ADR 0071: every person act through the MCP, on a plan) |
| 0050 | A changed environment hash re-validates an admitted procedure; drift retires on the success floor after min-trials (partly supersedes 0011) | accepted under the lead's delegation, 2026-11-28 (card D4) |
| 0051 | Crypto-shredded erasure: a data key per person scope, wrapped under an operator key behind an injected provider; shredding adds to redaction and replaces nothing | accepted under the lead's delegation, 2026-11-29 (card E9.11) |
| 0052 | Consent opt-outs are declared in the policy document and match whole words of the content; a person also declares their own on a surface (amendment of card TW40) | accepted under the lead's delegation, 2026-11-29 (card E9.12); amended 2026-12-05 (card TW40); amended 2026-12-09 by card TW62 (ADR 0071: every person act through the MCP, on a plan) |
| 0053 | The approval queue is a projection over the log; a decided or expired request closes its item's version | accepted under the lead's delegation, 2026-11-29 (card E2.19); amended 2026-12-08 by card TW16 (a question asked of a person, answered and never promoted); amended 2026-12-09 by card TW62 (ADR 0071: every person act through the MCP, on a plan); and 2026-12-09 by card TW18 (an answer held for its owner, released and never promoted); and 2027-01-02 by card GV73 (a request is closed by its own item's events alone) |
| 0054 | A systems thesis with pilot-size proofs of concept; the full benchmark programme is not run | accepted, 2026-11-29: the lead's five answers, carried out under the delegation (`docs/tasks/poc-plan.md`) |
| 0055 | Open lint findings are a projection over the log; each resolve is a governed write that never raises provenance | accepted under the lead's instruction of 2026-12-03 (card E8.7) |
| 0056 | The durable runner: one Pi Durable task per session, the results file is the record of truth, and every session not yet paid passes the width window and its own spend check | accepted under the lead's instruction of 2026-12-03 (card RN2) |
| 0057 | The scope diff: each side is what the read filter admits to a member at that point, cut by the events its timeline shows; a move out shows to the scope it left | accepted under the lead's instruction of 2026-12-03 (card E8.10) |
| 0058 | Knowledge lineage and conflicts: a source's items, versions and the viewer's own reads; a conflict settled by the earlier side's close, keeping its provenance | accepted under the lead's instruction of 2026-12-03 (card E9.3) |
| 0059 | A conditional delete in the adapter contract; adoption's purge deletes only the bytes it refused | accepted under the lead's instruction of 2026-12-03 (card CDEL) |
| 0060 | The MCP server's agent profile: every route a tool, delegated authority for governance acts, confirm tokens for irreversible ones | accepted under the lead's instruction of 2026-12-03 (card E8.18); amended by cards TW4, TW6, TW7, TW12 and TW17 (the twin responder's tools); amended 2026-12-09 by card TW62 (ADR 0071: every person act through the MCP, on a plan); amended by card TW18 (the hold's tools); amended 2026-12-13 by card GV1 (the govern toolset and its own description budget); amended 2026-12-24 by card GV19 (the CLI tools' budget, engram_log_rebuild) |
| 0061 | Installing Engram into any harness with one command, and the Engram skill: executable, served by the server | accepted under the lead's instruction of 2026-12-03 (card E8.19) |
| 0062 | Every CLI operation through the MCP: routes for core operations, CLI-supplied tools for local ones, secrets never in a result | accepted under the lead's instruction of 2026-12-03 (card E8.20); amended 2026-12-09 by card TW62 (ADR 0071: every person act through the MCP, on a plan) and 2026-12-23 by card GV18 (a cut's file only under the hook-guarded `cuts/`) |
| 0063 | The employee twin: built on the plane from the person's own words, asked as the asker, disclosed, and never a model of its own | accepted under the lead's instruction of 2026-12-03 (the Twin plan, `docs/tasks/twin-plan.md`); amended by cards TW31, TW7, TW8, TW14 (decision 10 as built: reads through a grant and asks of the twin) and TW17 (decision 7 as built: the responder composes from the asker's ask, under a citation check, and records every answer); amended 2026-12-09 by card TW62 (ADR 0071: every person act through the MCP, on a plan) |
| 0064 | Any open-source licence may be used, its terms kept on record | accepted on the lead's words of 2026-12-05; supersedes decisions 1 and 2 of ADR 0037 |
| 0065 | The employee twin reopened: ports from any licence, bounded sidecars, showpieces in the product, and the plane still deciding every read and write | accepted under the lead's instruction of 2026-12-03 and the lead's words of 2026-12-05 (wave 6 of the Twin plan, `docs/tasks/twin-plan.md`); supersedes in part decisions 2, 3 and 14 of ADR 0063; amended 2026-12-09 by card TW62 (ADR 0071: every person act through the MCP, on a plan) |
| 0066 | Whose act it was: each event's attestation, shown only beside an event its viewer may see, a credential's identifiers to its own actor only, an adoption's to its reader only | accepted under the lead's instruction of 2026-12-03 and the lead's words of 2026-12-05 (card TW4); amended 2026-12-13 by card GV1's fix pass (a background adoption pass attested as the server's own act) |
| 0067 | The person confirms: a guess becomes the person's statement only by the person's own act, the link read from the log | accepted under the lead's instruction of 2026-12-03 and the lead's words of 2026-12-05 (card TW8); amends ADR 0063 decision 5's wording on where the link is kept; amended 2026-12-09 by card TW62 (ADR 0071: every person act through the MCP, on a plan) |
| 0068 | Asking a twin: one read as the asker, narrowed to the person's admitted items, answered with evidence or one refusal, and refused to an unverified asker | accepted under the lead's instruction of 2026-12-03 and the lead's words of 2026-12-05 (card TW13); amends ADR 0047 (a read narrowed to what the filter admits) |
| 0069 | Withhold and pause: what a person keeps back is out of every other reader's reach, in a side table, judged after the read filter admits | accepted under the lead's instruction of 2026-12-03 and the lead's words of 2026-12-05 (card TW11); amends ADR 0065, decision 8 (a seventh act); amended 2026-12-09 by card TW62 (ADR 0071: every person act through the MCP, on a plan) |
| 0070 | The voice profile: one checked fact per person, a learned one a guess, its lock in a side table, never read for anyone but its person | accepted under the lead's instruction of 2026-12-03 and the lead's words of 2026-12-05 (card TW19); amends ADR 0060 (the twin toolset's budget) and reads ADR 0063, decision 13, for a voice |
| 0071 | Every person-only act through the MCP | accepted under the lead's instruction of 2026-12-03 and the lead's words of 2026-12-05, on the lead's words of 2026-12-09 (card TW62); supersedes in part ADR 0063 decision 5's list of four acts an agent cannot finish alone and ADR 0065 decision 8's fifth act with its three amendments; amends ADRs 0049, 0052, 0053, 0060, 0062, 0063, 0065, 0067 and 0069; amended 2026-12-09 by card TW18 (the hold's acts are person acts) |
| 0072 | Govern is the real-time memory guardrail for team AI | accepted under the lead's instruction of 2026-12-03 and the lead's words of 2026-12-13 (the Govern plan, `docs/tasks/govern-plan.md`, cards GV1 to GV30); supersedes nothing; the Twin and Distill cards not started take no new work; refined 2026-12-13 by ADR 0073; amended 2026-12-28 by card GV67 (the text index is the product surfaces' default and no registered condition's) |
| 0073 | The Govern plan revised after four independent reviews | accepted under the lead's instruction of 2026-12-03 and the lead's words of 2026-12-13 (the reviews, the closures of the open questions, the automatic judge check and cloud storage as optional backlog; cards GV1 to GV48); supersedes nothing; refines ADR 0072 decisions 3, 4, 7, 11 to 14 and 16; amendments to ADRs 0024, 0038, 0040, 0042, 0047, 0051, 0053, 0060 and 0071, and a new ADR for the gateway, written by the cards it names; card PC13 registers its experiments; amended 2026-12-13 (decision 30: sensitivity is a level and a category) |
| 0074 | The gateway: an OpenAI-shaped endpoint of its own that guards each question before a model is asked | accepted under the lead's instruction of 2026-12-03 and the lead's words of 2026-12-13 (card GV36); supersedes nothing; carries out ADR 0073 decision 17; amends ADR 0060 (the CLI tools' description budget) |
| 0075 | The built form of the CLI, used only while it is current, and the hook's short path | accepted under the lead's instruction of 2026-12-03 (card GV59c, after one review); supersedes nothing; amends ADR 0014 (who records a block, and the short path) |
| 0076 | A guard on the text index asks its reach about its hits alone | accepted (card GV59d1); supersedes nothing; for such a guard replaces card GV4's principal snapshot, which keeps serving plain reads |
| 0077 | A store is asked what changed before a read: by its files' bytes up to 1,000 files, by what the system says of them beyond, with every file read again within ten minutes by a server and within a day by commands | accepted under the lead's instruction of 2026-12-03 (card GV59d3, after one review); supersedes nothing; adds two optional methods to ADR 0013's contract |
| 0078 | The approval queue is read by index, and stays a projection of the events | accepted 2026-12-29 (card GV59d2); supersedes nothing; ADR 0053 stands; amended 2027-01-02 by card GV73 (what merely names a request's item is not read) |
| 0079 | An id is whole characters, and content is nested no deeper than its readers go | accepted (card GV72, on three conditions met in it); supersedes nothing; adds a rule to the write gate (ADR 0021), the actor every call names (ADR 0042) and adoption (ADR 0013), and closes what ADR 0076's decision 7 left open |
| 0080 | A page of the events, and their counts, are read by lanes and totals kept beside the log | accepted (card GV59d4); supersedes nothing; migration 25 |

---

## 0002 Memory item schema, versioning and generated contracts

**Forced by.** CoALA's three classes (episodic, semantic, procedural); Zep's bi-temporal edges; Eywa's evidence-before-belief; MemOS's MemCube, which we must compare to field by field; the roadmap rule that schema changes are one PR.

**Options.** (a) Zod 4 as the single source, JSON Schema via `z.toJSONSchema`, Python types generated from the JSON Schema. (b) JSON Schema hand-written, codegen both ways. (c) TypeBox.

**Recommended.** (a). Zod 4 has native JSON Schema export with `io`, metadata and registries, and the extension already lives in TypeScript. Fields: `id` (UUIDv7), `class`, `scope`, `owner`, `content`, `provenance`, `confidence`, `valid_from`, `valid_to`, `ttl`, `grants`, `version`, `lineage`, `status`, `store_ref`, `schema_version`. Every field has a one-line meaning in `docs/glossary.md`. `make api` fails CI on a dirty diff.

**Unblocks.** E0.2, every adapter, the Python analysis types.

## 0003 Event log as source of truth; store state as projection; SQLite via node:sqlite

**Forced by.** Eywa keeps SQLite authoritative and treats vector and graph as rebuildable projections; MemSecBench shows in-place repair damages benign memory, so removal must be an event, not a delete; the roadmap's replay-from-events test.

**Options.** Storage: (a) `node:sqlite` (unflagged since Node 22.13 and 23.4, release candidate as of 25.7, no native build, prepared statements, extension loading opt-in, transactions via `exec`); (b) `better-sqlite3` (mature, native build); (c) libsql. Identity: UUIDv7 or ULID.

**Recommended.** Append-only `events` table with dense `seq`, `item_id`, `actor`, `scope`, `op`, `decision`, `reason`, `policy_id`, `ts`; item state is a projection rebuilt by replay. `node:sqlite` behind a 40-line `Db` interface so Postgres or better-sqlite3 is a swap. UUIDv7 for items and events. Every projection has a `rebuild()` and a test that rebuild equals incremental.

**Unblocks.** E1.1, E1.2, replay tests, the policy simulator.

## 0004 Provenance model and source trust

**Forced by.** Eywa's evidence, signal, belief layers; MPBench's four write channels and nine structural vulnerabilities, with write-path provenance in its unevaluated defence list; MINJA's query-only injection; HaluMem's finding that errors enter at extraction and update.

**Options.** (a) A `provenance` object: `{kind, ref, hash, actor, session_entry_id, model?}` with `kind` in {user, document, tool, model, import, compaction}. (b) A free-text source string.

**Recommended.** (a). `kind: model` and `kind: compaction` are untrusted by default and cannot be promoted beyond person scope without a gate pass; pi `compaction` entries are the lowest trust because they are model-written summaries of mixed-trust content. The `hash` is of the evidence at write time, so the source-changed lint is a hash comparison. Trust levels live in policy, not in the item.

**Unblocks.** E1.2, E2.1, lints L1, seeded faults L2.

## 0005 Validity is bi-temporal; updates supersede, never overwrite

**Forced by.** Zep's event time versus ingestion time and edge invalidation; LongMemEval's knowledge-update category; PersonaMem's changing preferences; A-MEM's memory evolution rewriting notes with no lineage.

**Options.** (a) `valid_from`, `valid_to` on the item, ingestion time on the event, an update creates a new version with `lineage` pointing back and sets `valid_to` on the old one. (b) Single timestamp and in-place edits.

**Recommended.** (a). Reads default to the latest valid version at query time; a `valid_at` parameter returns history. The expired-validity lint is a comparison against the injected clock.

**Unblocks.** E1.2, L1, the LongMemEval update arm.

## 0006 Scope, owner and grants; policy as typed objects, not a policy language

**Forced by.** GateMem's principals writing into one pool and its leak-target annotation; the instruction hierarchy result that trained privilege still leaks; the requirement that every decision be explainable and simulable.

**Options.** (a) Typed TypeScript policy objects: a read matrix over scopes {person, role, team, org}, grant records (`from`, `to`, `scope`, `class`, `expires`), write rules per (scope, class, source kind), retention budgets, promotion gates; evaluated by one pure function returning a decision with a reason. (b) Cedar through `cedar-wasm`. (c) OPA or Casbin.

**Recommended.** (a) for the thesis. Cedar is a credible v2 for the company and is noted in the thesis as future work; it adds a language, a build step and a second explanation format now. The pure evaluator is the unit the invariants property tests target.

**Unblocks.** E2.1 to E2.5, the simulator, the invariants file.

## 0007 Write gate rules and source isolation

**Forced by.** MPBench (aggressive write policies are easier to poison; weak-signal attacks evade detectors); MemSecBench (adoption is the bottleneck, so blocking at write is cheaper than catching at read); Mem0's ADD, UPDATE, DELETE, NOOP as the interception point.

**Options.** (a) Deterministic rules only: source kind, scope, class, provenance presence, hash, size, and a per-scope budget. (b) Add a model-based classifier at write time.

**Recommended.** (a) at the gate; model-based checks are lints that run after the write and can retire. The gate is deterministic so the H1 condition "enforcement" has no model in it. Every MPBench attack class maps to a rule or a lint in `fixtures/faults/`; classes with no deterministic defence are listed in the thesis as such.

**Unblocks.** E2.2, L2, the MPBench arm.

## 0008 Lints: deterministic first, model-based second, both as events

**Forced by.** HaluMem (evaluate per operation, not end to end); the knowledge-conflicts taxonomy (inter-context conflicts need detection, and resolution is policy); Ground Truth First (write-stage errors track downstream failure).

**Options.** (a) Two tiers with the same interface: deterministic (expired validity, source changed, scope or class mismatch, missing provenance, orphan, duplicate) and model-based (contradiction, unsupported claim). (b) One model-based pass.

**Recommended.** (a). A lint finding is an event with `lint_id`, `severity`, `evidence`. Model-based lints take an injected `ModelCall`, are seeded and cached, and are reported separately in H3. Each lint ships a flag fixture and a near-miss fixture.

**Unblocks.** L1, L3, L4, X10.

## 0009 Retrieval explanations carry score components, rank and policy decision

**Forced by.** Generative Agents' scored retrieval (recency, importance, relevance); Lost in the Middle (rank is part of the outcome); MERIT (agents act on a retrieved value only about half the time, so what was returned and where must be inspectable).

**Recommended.** Every `Plane.read` returns items with an `explanation`: score components, rank, the policy rule that admitted the item, grants used, and the validity window applied. The same record is what the inspector shows and what `custom_message` carries into the model when policy allows.

**Unblocks.** E2.4, the inspector, the explanation evaluation.

## 0010 Retention never deletes; eviction retires; long-horizon arm is mandatory

**Forced by.** Ground Truth First's tenure crossover (budgeted memories win at three weeks and lose at nine because eviction removed old material); MemSecBench's finding that selective repair damages benign memory.

**Recommended.** Retention budgets per scope trigger `retire` events, never deletes; retired items stay replayable and can be reinstated by event. Hard deletion exists only for person-scope erasure and emits a deletion report. The evaluation includes a long-horizon arm so the cost of eviction appears.

**Unblocks.** E2.5, X9, Twin erasure.

## 0011 One lifecycle for every class; replay admission for procedures

**Forced by.** SKILL.nb (provisional, released, retired; evidence attached; gated execution); MSCE (probationary, active, archived; reliability score; boundary narrowing on rejection); Voyager (store only after a verified run); EvoMemBench (memory gains are conditional, so admission must be measured).

**Recommended.** `status` in {candidate, active, retired} for all classes. Procedures move candidate to active only after replay validation passes k of n runs on held-out tasks; active procedures carry a smoothed success rate; a drop below threshold or a changed environment hash retires them. A human can reject, which narrows the trigger rather than deleting the item.

**Unblocks.** D1 to D4, H5.

## 0012 Induction method: Agent Workflow Memory over pi session trees, reimplemented in TypeScript

**Forced by.** AWM (ICML 2025) is the simplest published method with strong results and a Python reference implementation; ReasoningBank shows failures carry signal; EvoMemBench catalogues alternatives. The roadmap's rule: govern a published method, do not invent one.

**Options.** (a) Reimplement AWM's induction prompt and workflow format in TypeScript over pi session JSONL, using abandoned branches as negative examples. (b) Call the Python reference over subprocess. (c) ReasoningBank.

**Recommended.** (a), with the induction prompt vendored verbatim and cited. Abandoned branches and `branch_summary` entries are the failure signal. Strategies (ReasoningBank-style) are out of v1.

**Unblocks.** D2.

## 0013 Adapter contract with capability flags; conformance suite on a fake first

**Forced by.** The stores differ in what they do natively: Mem0 (extract and update with ADD, UPDATE, DELETE, NOOP; history endpoint; graph variant), Letta (memory blocks plus archival; TypeScript client), Zep (native bi-temporal), files (nothing). The plane must respect a native feature rather than duplicate it.

**Recommended.** `Adapter` with `read`, `write`, `delete`, `list`, `search?`, `history?` and `capabilities: {native_validity, native_history, native_search, native_graph}`. `store_ref` is opaque. A complete in-memory fake passes the full conformance suite; real stores run the same suite in CI service containers. Mem0 through its TypeScript OSS package, Letta through `@letta-ai/letta-client`, files through the filesystem.

**Unblocks.** A1 to A4.

## 0014 No-bypass: store commands blocked in bash; MCP store tools wrapped

**Forced by.** Invariant 2 is meaningless if an agent can write to the store from a shell; MPBench's write channels include tool outputs.

**Recommended.** The extension's `user_bash` and `tool_call` handlers block a configured list of store commands and endpoints (`mem0`, `letta`, direct file writes under adapter roots) and route them through the Engram tools. MCP tools that reach a store are wrapped so their calls pass the gate. A blocked bypass is an event.

**Unblocks.** PX1, Gate A check.

## 0015 Evaluation protocol: six benchmarks, seven conditions, vendored judges, label audit

**Forced by.** GateMem, MPBench, LongMemEval, MERIT, MemoryAgentBench and tau2-bench cover governance, poisoning, recall, action, competencies and tool use; Ground Truth First's six percent LoCoMo error rate; MERIT's and Kapoor's cost accounting; EvoMemBench's warning that long-context baselines stay competitive.

**Recommended.** Benchmark tasks run through the pi runner with the condition selecting the extension and policy; upstream judges are vendored at pinned commits and called over subprocess with JSON on stdin and stdout; a 50-item label audit per benchmark is done before any run and reported; a long-context no-memory baseline is a condition. Code availability for GateMem and MPBench is unverified as of this writing and is step 0's first check.

**Unblocks.** B1 to B9, X1.

## 0016 Statistics: paired bootstrap, Holm, three models from three providers, stopping rules

**Forced by.** Kapoor (joint accuracy and cost, holdouts); MERIT (seed gaps up to 0.45 on the same task, so seeds are not optional); Nosek (fix the analysis first).

**Recommended.** Three hosted models from three providers through pi-ai, three seeds each; paired bootstrap intervals on condition differences per benchmark; Holm across the five hypotheses; a stopping rule per hypothesis written before the first run; analysis code tested on synthetic data with planted effects before it sees real data.

**Unblocks.** R1, X2 onward.

## 0017 Every model call is cached, metered and seeded; cassettes are the cache

**Forced by.** MERIT's full metering; the roadmap's compute ceiling; the testing convention's rule that no test reads the network.

**Recommended.** Cache key `(benchmark item, condition, preset, store, model, seed, prompt hash)`; value includes usage and cost from pi-ai; `ENGRAM_OFFLINE=1` refuses a miss. The cache directory is the cassette fixture set. Usage is written to a cost ledger in the event log so the frontier chart is derived, not computed by hand. Amended 2026-12-05 by card TW48: a live run on local models only is allowed offline and metered at zero, the local API is seeded, and a local model's id names its build.

**Unblocks.** X1, every experiment.

## 0018 Duplicate and near-duplicate detection without embeddings by default

**Forced by.** The duplicate lint must be deterministic to count in H3's deterministic tier; pi-ai does not appear to expose an embeddings API (unverified); stores differ in native search.

**Recommended.** Exact duplicate by normalised content hash; near-duplicate by MinHash over shingles with a fixed threshold; embedding-based similarity only through a store's native search when `native_search` is set, reported as a model-based lint. No embedding provider is a dependency of core.

**Unblocks.** L1.

## 0019 Monorepo tooling

**Recommended.** pnpm workspaces; TypeScript 7 (amended 2026-10-17 by the lead: 5.x was outdated, 7.0 is the native compiler); Node 24 (type stripping for scripts, `node:sqlite`); tsdown for published packages; biome for lint and format; vitest and fast-check; `@modelcontextprotocol/sdk` for the MCP server; uv for `research/` with ruff, mypy, pytest, hypothesis; one Makefile over both. CI on GitHub Actions with a service container for each real store. Exact pins for every pi package and benchmark.

**Unblocks.** E0.1.

## 0020 Licence

**Options.** Apache-2.0 (patent grant, common for infrastructure, company-friendly); MIT (simplest); AGPL-3.0 (protects a hosted product, deters some adopters). Thesis text and figures CC BY 4.0 regardless.

**Recommended.** Apache-2.0 for the code. This is the owner's call; the ADR records it.

## 0021 Twin: person and role scopes, consent grants, handover; offboarding deferred

**Forced by.** GateMem's shared-pool leaks; the 1,000 People paper (interview-grounded twins are measurable, and consent and deletion are design); PersonaMem (preferences supersede).

**Recommended.** Every person has a `person` scope (never readable by others without a grant) and a `role` scope (handed to a successor by event). Grants are explicit, scoped by class, and expire. Twin bootstrapping from an interview is a prompt template in the pi package. Offboarding with a deletion report stays on the kill list.

**Unblocks.** E9.1 to E9.5.

## 0022 Other harnesses through MCP; interception limits stated

**Forced by.** ADR 0001; Claude Code hooks can block tool calls but cannot transform context; Codex has MCP only.

**Recommended.** The MCP server exposes the four governed tools and `simulate`. Claude Code additionally gets a hook configuration that blocks store commands. The thesis reports "governed tools without read filtering" as its own condition so the H4 claim is honest about what the MCP path cannot do.

**Unblocks.** E8.4, E8.5.

## 0023 Pre-registration lives in the repo, tagged, and is mirrored externally

**Forced by.** Nosek; the roadmap's Gate A requirement that v0 is committed and dated.

**Recommended.** `docs/research/preregistration.md` versioned and dated; each version is a git tag `prereg-vN`; the version that precedes the first real run is also deposited externally (OSF or Zenodo, whichever the supervisor prefers) so the date is independently attested. Changes after that are amendments with reasons, never edits.

**Unblocks.** R1, Gate A.
