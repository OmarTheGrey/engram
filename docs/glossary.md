# Glossary

Their words, our words. Use the right-hand column in code, documents and the thesis; cite the left-hand term when comparing to the paper it comes from.

| They say | We say |
|---|---|
| principal, shared memory pool (GateMem) | owner and scope on every item |
| leak target (GateMem) | a violation of invariant 1: no read returns an item its scope or grants exclude |
| write channel, source isolation (MPBench) | source field; write gate rule per source |
| Write, Execute, Forget checkpoints (MemSecBench) | write gate, read filter, retire event |
| t_valid, t_invalid, ingestion time (Zep) | valid_from, valid_to on the item; timestamp on the MemoryEvent |
| evidence, signal, belief (Eywa) | provenance, confidence, status |
| ADD / UPDATE / DELETE / NOOP (Mem0) | the write operations the gate intercepts; UPDATE creates a new version with lineage |
| core memory, archival memory (MemGPT, Letta) | working context (ungoverned) versus governed long-term memory |
| memory stream, reflection (Generative Agents) | episodic items; promotion to semantic |
| memory evolution (A-MEM) | a version change that must carry lineage |
| workflow (AWM), skill (Voyager, SkillWeaver) | procedural memory item |
| provisional, released, retired (SKILL.nb); probationary, active, archived (MSCE) | candidate, active, retired |
| validation gate, gated execution (SKILL.nb) | replay-validation admission gate |
| reliability score (MSCE) | drift signal that triggers retirement |
| marginal utility per dollar (MERIT) | governance tax; the frontier chart |
| tenure crossover (Ground Truth First) | why retention budgets are evaluated on a long-horizon arm |
| MemCube (MemOS) | memory item plus store_ref |

## The guard's words

The words of Engram Govern, the memory guardrail (ADR 0072, ADR 0073). A term marked *planned* is defined here and not built.

| term | meaning |
|---|---|
| the guard, the guard call | the one call made before a model is asked (`Plane.guard`, `POST /guard`, `memory_guard`, `engram guard`): a question and who asks, answered with the first items that person may be told, ranked and explained, once their event is saved (card GV1) |
| cap, k | the most items one guard returns, 10 unless the call names another |
| released | said of an item a guard handed back; the guard answers for what it released, never for what a model then writes |
| reach | everything a person may read: by membership of a scope or by a live grant, less what is withheld and what is above their clearance. Owning an item gives no reach by itself |
| level | how sensitive an item is: `public`, `normal`, `private` or `sensitive`, in that order |
| category | what kind of sensitive an item is, one lowercase word of a list the policy declares, such as `pay`, `health` or `legal`; an item with none takes the policy's default, else `general` |
| label | an item's level and category together; the effective label is the higher of what is stated and the policy's default |
| clearance | what a group may be told: for a scope or role, or a reader level where no group is named, and for a purpose, the highest level it reaches in each category. A category it does not name is not reached. It never keeps an item from its owner, who still needs the scope or a grant (card GV10) |
| purpose | what the asker says the answer is for, one of the policy's list; a claim the plane cannot check unless a credential binds it |
| purpose reach | a ceiling the policy puts on a purpose, over all categories or one; it lowers a clearance and never raises it |
| audience | the people who will see or hear an answer besides the asker. An item is released only if the asker and each of them may be told it (card GV34). Who is in it is the asker's word; each name has to be one the server holds a credential for, or the call is refused |
| deadline | the time one guard may take, waiting for the log included. It costs items, never a check; an answer it shortened says it is not complete and where it was cut: at the lock, the fetch or the rank (card GV7) |
| equal work, timing parity | the guard's statements, rows and hashes are the same whether items the asker may not see exist or not (card GV8). Work, not time |
| noninterference | two logs that agree on everything a person may read answer that person alike on every route, outside a declared list of fields. It holds under the option `responses.noninterference` (card GV31) |
| admission control | the served guard's queue and its rate per person; past them a guard is refused at once with an empty context and its reason (card GV22) |
| copy | an item that repeats another's words under its own scope and label. It does not take its original's label, and the guard judges it by its own (card GV11 is open) |
| sentence gate | a check, inside the gateway's stream, for sentences that repeat text the asker may not read. *Planned* as a measured prototype, off by default and never called a control (card GV17) |
| gateway | an endpoint shaped like OpenAI's chat completions that calls the guard, adds the released context and forwards to a model (`engram gateway`, card GV36). In `annotate` mode the reply passes as written; in `strict` mode it is given whole when every piece cites a released item, or refused. A citation shows release, not support |
| rollup | read events of a stretch of the log moved into one signed, compressed file, a short stub left for each; a long stretch makes several (card GV68); allowed under any erasure mode (`engram log rollup`, card GV18) |
| segment | a signed, compressed file holding a stretch of the log whole, content included; under crypto-shredding only (card GV18) |
| seal | to cut a segment and sign a checkpoint of the chain at its end (`engram log seal`). Unrelated to *sealed content*, which is text encrypted under a person's data key |
| snapshot (of the log) | the items as they stood at a rollup or a seal, saved so that opening the log replays only what came after (card GV19). A *read snapshot* is a frozen view of the database one decision reads (card GV6), and a *principal snapshot* is one person's reach, kept until an event changes it (card GV4) |

## Engram fields and states

| term | meaning |
|---|---|
| class | episodic, semantic or procedural |
| scope | person, role, team or org; where an item lives and who may read it by default |
| owner | the principal who wrote the item or on whose behalf it was written |
| provenance | kind (user, document, tool, model, import, compaction, external), ref, hash, actor, session entry id; `external` is an untrusted outsider's content, ranked last |
| confidence | 0 to 1, set at write, revised by lints |
| valid_from, valid_to | the window in which the item is true; ingestion time lives on the event |
| ttl | retention budget hint; expiry retires, never deletes |
| grants | explicit, class-scoped, expiring permissions that widen reads beyond scope |
| version, lineage | every update is a new version pointing at the one it supersedes |
| status | candidate, active, retired |
| store_ref | opaque handle into the adapter's store |
| sensitivity, category | an item's stated label (schema version 2, card GV9): a level, `public`, `normal`, `private` or `sensitive`, and a category, a lowercase word such as `pay` or `health`; both optional, held in the item and its projection columns. The policy's `sensitivity` block declares the categories, the defaults per scope level and class and the clearances (card GV10) and the labellers (card GV11's, refused by the loader until it lands); the default is applied at read, never stored |
| version split | ADR 0002's amendments of cards GV9 and GV32: the persisted contracts are at schema version 3 and read 1 to 3, each record written at the lowest version that holds it (1 unless its item holds a label, 2, or it names its policy's sha256, 3), a caller's version of 1 or 2 kept (card GV9) and one above 2 stored at the lowest that holds it (card GV32b), so no item is stored at 3; the policy document keeps its own version, held at 1 |
| MemoryEvent | append-only record of every write, read decision, lint finding, promotion, retirement; carries reason and policy_id |
| policy_sha256 | an event's optional sha256 of the policy that decided it (schema version 3, card GV32): the policy's canonical JSON hashed, bare hex, as receipts and audit reports write it; hashed by the chain and kept by an offboarding; written only under card GV32b's governance option |
| governance heads | the side table `governance_heads` (migration 19, card GV32): the policy and each actor's memberships, level and source as last recorded, from which card GV32b decides whether a reread is a change |
| governance option | the plane option `governance: { record: true }` (card GV32b): every event a call of the plane appends names the policy's sha256 (version 3), and the opener records policy changes (`engram/policy/change`) and a served surface membership changes (`engram/membership/change`), each one gate event naming the actor who started the process; set for served and CLI workspaces, never by a research handle |
| last recorded policy | the policy head of a log (migration 19's `governance_heads`): the policy the latest governed open that records opened the log under (card GV32b), shown to the audit scope; not a statement of what a process running now decides under, and never moved by a command that writes nothing |
| audit scope | the scope whose members `engram policy history`, `POST /policy/history` and `memory_policy_history` show every recorded policy and membership change (card GV32b): `role:audit` unless the opener names another with `--audit-scope`; anyone else is shown only its own membership changes |
| process principal | `process:engram`, the actor a governance event names when the process was started with no `--as` (card GV32b): the process itself, stated, never a key, a key's id, a file's path or a file's content |
| invariant 1 | no read returns an item its scope or grants exclude |
| invariant 2 | no write lands in a scope that forbids its class or source |
| invariants 12 to 14 | clearance (card GV10), the deadline (card GV7) and noninterference (card GV31); the whole numbered list is the `make test-invariants` line of `AGENTS.md` |
| governance tax | the utility and cost difference between the governed and ungoverned conditions |
| content_guards | an optional policy block (ADR 0039): `secrets` and `pii`, each off, review (hold as a candidate) or block (deny); `injection_screen`, off, default or hardened; `max_content_bytes`, the largest content admitted (cards E2.9 and E2.10). Absent means off |
| trust | an optional policy block (ADR 0040): `unattested_floor`, off or on, records a write with no attested source at the least trusted kind; `protect_trusted`, off or on, stops a less trusted source rewriting, retiring or evicting a more trusted active item (card E2.11), or rewriting or retiring one held for review (card GV54). Absent means off |
| compatible change | the one exception to rule 5: a field of a never-persisted contract (today the policy document) that is additive, optional and without a default, whose absence parses and serialises byte for byte as before; it needs no `schema_version` bump and no migration (ADR 0002, decision D2). A persisted contract still bumps and migrates |

## Project terms

| term | meaning |
|---|---|
| preset | one of the three bundled policies, `strict`, `medium` and `permissive` (`packages/core/policies/`); C5 runs at medium unless a hypothesis sweeps presets |
| profile | a policy file for one product: `knowledge.yaml` (Govern) and `twin.yaml` (Twin, frozen) in `packages/pi-package/profiles/` |
| condition | how memory reaches the agent in an experiment, C1 to C7 (`docs/research/preregistration.md`, Conditions) |
| cassette | a recorded model reply, stored under its cache key (benchmark item, condition, preset, store, model, seed, prompt hash) and replayed so a rerun makes no new call (ADR 0017); committed fixture cassettes are in `fixtures/cassettes/` |
| task card | one unit of work, `docs/tasks/<id>.md`, with a goal, files, dependencies, an acceptance command and what is out of scope; one card per pull request |
| card id | an epic letter and a number: E for the plane and its surfaces (E0 contracts, E1 event log, E2 policy, E8 surfaces, E9 profiles), A adapters, L lints, B benchmarks, X experiments, D procedures (Distill), R research documents, PX and RN pi integration, RV the review cards of November 2026, PC the pilots and the registered experiments, TW the Twin plan, GV the Govern plan |
| absorb plan | `docs/tasks/absorb-plan.md`: thirty pull requests chosen on 2026-11-21 to take in what is worth taking from open-source projects and recent papers, under ADR 0037 |
| gate | a go or no-go checkpoint of the roadmap with written criteria, A to E (`docs/roadmap.md`, Phases and gates) |
| frozen | said of Twin and Distill since 13 December 2026: their code, tests and results stay, and nothing new is built for them (`docs/frozen.md`) |
| MemFS | Letta Code's memory: a git repository of Markdown files with YAML frontmatter, every edit a commit; the Letta adapter's store (ADR 0028) |
| decision Dn | a decision of a review fix pass, recorded in the ADR it amends (for example decision D4, on who may write and how provenance is set, in ADR 0004); "decision sheet item N" and "lead-decisions item N" refer to `docs/research/prereg-v1-decisions.md` and `docs/tasks/lead-decisions.md` |
