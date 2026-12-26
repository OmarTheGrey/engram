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
| sensitivity, category | an item's stated label (schema version 2, card GV9): a level, `public`, `normal`, `private` or `sensitive`, and a category, a lowercase word such as `pay` or `health`; both optional, held in the item and its projection columns. The policy's `sensitivity` block declares the categories, the defaults per scope level and class, the clearances and the labellers, read by cards GV10 and GV11 and refused by the loader until they land; the default is applied at read, never stored |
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
| governance tax | the utility and cost difference between the governed and ungoverned conditions |
| content_guards | an optional policy block (ADR 0039): `secrets` and `pii`, each off, review (hold as a candidate) or block (deny); `injection_screen`, off, default or hardened; `max_content_bytes`, the largest content admitted. Absent means off; until card E2.9 (secrets, pii, max_content_bytes) or E2.10 (injection_screen) lands, the loader refuses any value but off |
| trust | an optional policy block (ADR 0040): `unattested_floor`, off or on, records a write with no attested source at the least trusted kind; `protect_trusted`, off or on, stops a less trusted source rewriting, retiring or evicting a more trusted active item. Absent means off; until card E2.11 lands, the loader refuses on |
| compatible change | the one exception to rule 5: a field of a never-persisted contract (today the policy document) that is additive, optional and without a default, whose absence parses and serialises byte for byte as before; it needs no `schema_version` bump and no migration (ADR 0002, decision D2). A persisted contract still bumps and migrates |

## Project terms

| term | meaning |
|---|---|
| preset | one of the three bundled policies, `strict`, `medium` and `permissive` (`packages/core/policies/`); C5 runs at medium unless a hypothesis sweeps presets |
| profile | a policy file for one product, with its screens: `knowledge.yaml` (Govern) and `twin.yaml` (Twin) in `packages/pi-package/profiles/` |
| condition | how memory reaches the agent in an experiment, C1 to C7 (`docs/research/preregistration.md`, Conditions) |
| cassette | a recorded model reply, stored under its cache key (benchmark item, condition, preset, store, model, seed, prompt hash) and replayed so a rerun makes no new call (ADR 0017); committed fixture cassettes are in `fixtures/cassettes/` |
| task card | one unit of work, `docs/tasks/<id>.md`, with a goal, files, dependencies, an acceptance command and what is out of scope; one card per pull request |
| card id | an epic letter and a number: E for the plane and its surfaces (E0 contracts, E1 event log, E2 policy, E8 surfaces, E9 profiles), A adapters, L lints, B benchmarks, X experiments, D procedures (Distill), R research documents, PX and RN pi integration, RV the review cards of November 2026 |
| absorb plan | `docs/tasks/absorb-plan.md`: thirty pull requests chosen on 2026-11-21 to take in what is worth taking from open-source projects and recent papers, under ADR 0037 |
| gate | a go or no-go checkpoint of the roadmap with written criteria, A to D (`docs/roadmap.md`, Phases and gates) |
| MemFS | Letta Code's memory: a git repository of Markdown files with YAML frontmatter, every edit a commit; the Letta adapter's store (ADR 0028) |
| decision Dn | a decision of a review fix pass, recorded in the ADR it amends (for example decision D4, on who may write and how provenance is set, in ADR 0004); "decision sheet item N" and "lead-decisions item N" refer to `docs/research/prereg-v1-decisions.md` and `docs/tasks/lead-decisions.md` |
