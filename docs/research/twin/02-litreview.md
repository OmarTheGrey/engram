# Twin research 02: what the literature review already knows about an employee digital twin

Written 2026-12-05 for the Twin research lane. Source of truth: the notes in `docs/readings/litreview/` (all in the format of `TEMPLATE.md`), plus the conclusions already drawn in `docs/research/absorb/09-twin-privacy.md`, `18c-multi-agent-sharing.md`, `14-competitors.md` and `docs/research/positioning.md`. No web source was read for this report; the web and codebase lanes are separate reports.

## How to read this

- The goal under study is Twin grown into a full employee digital twin: an agent that represents an employee (work knowledge, preferences, style, expertise), answers colleagues on the employee's behalf within what was granted, and hands role knowledge to a successor.
- Every implication cites a note by file name and quotes its number or claim as the note states it, with the note's table or section reference where the note gives one. A note that read only an abstract says so, and that is repeated here, because an abstract-level number is weaker evidence.
- "Engram today" says whether the plane already does it, checked against the code, ADRs and task cards on branch `twin-research` (head `88269a5f`). Where a note names a card that has since been renumbered or reused, that is flagged.
- Numbers that come from repository documents rather than notes (`packages/bench/PINS.md`, `docs/research/preregistration.md`) are labelled as such.

### Notes read in full for this report

Twin core: `2304.03442-generative-agents`, `2411.10109-generative-agents-1000`, `2504.14225-personamem`, `2606.24595-memaudit`, `2610.10265-pfm-pre-generation`, `2606.10062-deployment-time-memorization`, `2610.28315-disclosure-begets-disclosure`, `memctrl-neurips-2026`, `methods-crypto-shredding`.
Authority and delegation: `2606.24322-origin-bound-authority`, `2609.01836-authorization-laundering`, `2609.08258-revoked-but-authoritative`, `2610.16005-delegateguard`, `2610.29701-bceac`, `2605.08460-subagent-spawn-inheritance`, `2610.22959-safe-mem`, `2505.23643-fides`, `2607.06595-ghostwriter`.
Governance and evaluation: `2606.18829-gatemem`, `2606.24535-governed-shared-memory`, `2611.20144-heams`, `2610.11188-admit-and-present`, `2610.07309-retrieval-admissibility`, `2610.18052-bemula-unlearning`, `2610.31366-afterdeletebench`, `2604.16548-ltm-security-survey`, `2605.06527-stale-benchmark`, `2606.26511-memstrata-temporal-validity`, `2610.07715-old-facts-return`, `2609.23570-vibemembench`, `2610.14431-memform`, `2601.19935-mem2actbench`, `2511.03506-halumem` (key numbers), `2507.03724-memos` (key numbers).
Consolidation: `2605.08538-human-inspired-memory`, `2504.13171-sleep-time-compute`, `anthropic-components-of-agent-memory`, `claude-code-auto-memory`.
Organisational memory and products: `2608.00122-sap-organizational-memory`, `repo-ms-copilot-memory-purview`, `repo-glean-credal-agent-governance`, `repo-chatgpt-memory-controls`, `repo-claude-memory-controls`, `repo-chatgpt-claude-memory-formats`, `repo-zep-cloud-pricing-governance`, `repo-supermemory`, `repo-mem0-v3-entity-linking`, `repo-graphiti`, `repo-cognee`, `repo-google-adk-memory-service`, `repo-longmemory-openmemory`, `repo-langgraph-basestore`, `repo-mastra-memory`.
Identity, ingestion, privacy tooling: `repo-a2a-protocol`, `repo-keyhive`, `repo-mcp-spec-2026-07-28`, `repo-better-auth-oauth-provider`, `2403.04651-cedar`, `repo-cedar-toolchain`, `repo-whisper-cpp-transcripts`, `repo-web-capture-extractors`, `repo-docling`, `repo-presidio`, `repo-secret-scanners`, `repo-differential-privacy-libs`.
Frontier summary: `sota-2026` (October text and the November update).

## Summary: the strongest implications

1. **Seed the twin from an interview, not a profile form.** `2411.10109-generative-agents-1000`: interview agents reach GSS normalised accuracy "interview 0.83, survey 0.82, survey-plus-interview 0.86; demographic 0.74; persona 0.71" and Big Five normalised correlation 0.80. ADR 0021 promises an interview template; it does not exist (`docs/decisions/consistency.md`, finding F13).
2. **Preferences change, and missed updates are a quarter of personalisation failures.** `2504.14225-personamem`: of 100 GPT-4o failures, "48 lacked personalization, 24 missed a preference update". `2610.10265-pfm-pre-generation`: stale exposure "keyless store 70.3 percent; keyed store 0.000". The twin needs keyed preference slots so supersession is deterministic.
3. **Authority must be bound to the write-time origin; an agent cannot raise its own.** `2606.24322-origin-bound-authority`: TMA-NM "0 of 4,032 trials"; removing origin binding "gives ASR 44 / 28 / 22 percent". `2609.01836-authorization-laundering`: executors act on false authority "in 98.6 percent of trials (205 of 208)". Engram's provenance-from-harness and "model content carries no grants" (ADR 0021 D4) already follow this; ADR 0060's delegated authority actor, which may change grants with an agent-held confirm token, is the place to re-examine.
4. **What the twin reveals must be filtered before ranking and on every path.** `2606.24535-governed-shared-memory`: semantic search leak rate "0.439 (n=164)" under tenant authority, and a get-by-id scope bypass found only by live probing. `2609.08258-revoked-but-authoritative`: store-level filter 0 percent unsafe action against prompt hardening 37.2 percent.
5. **Inferred attributes must not become facts.** `2610.28315-disclosure-begets-disclosure` (abstract only): memory raises attribute leakage across sessions because agent guesses are affirmed; an instruction not to presuppose attributes brings leakage "near the no-memory level". Engram's person scope admits model content without review today.
6. **Users expect three distinct controls, and products fail them.** `memctrl-neurips-2026` (event page only): ChatGPT and Claude "surface restricted information in 77.4 to 83.3 percent of controlled cases". Engram has Incognito (consent opt-out with a window) and Forget (erase), not Withhold.
7. **Erasure has to follow derived copies.** `2610.31366-afterdeletebench` (abstract): recovery "in about two thirds of cases"; `2606.10062-deployment-time-memorization` (abstract): raw-only deletion leaves summary copies "recoverable in about 20 percent of instances". Engram shreds the person scope and sweeps lineage-derived store records; promotions stay by decision 38a; Distill procedures mined from a leaver's sessions are not covered.
8. **Governance costs personalisation, and the cost must be reported per class.** `2610.11188-admit-and-present`: personalised-memory-use failure "Bare 14.7, Gate 22.7, FC 22.3, PS 20.0". `2611.20144-heams`: recall governance cuts leakage "from 57.61 to 31.82 percent" at "4.80 points of helpfulness".
9. **Twin fidelity is measurable without task success.** `2606.24595-memaudit`: task completion "99.871 to 99.935 percent for every system including nomem", while category-balanced recovery separates systems. A twin audit is a pair: high recovery for the owner, zero for anyone else.
10. **The enterprise gap is documented by the vendors themselves.** `repo-ms-copilot-memory-purview`: retention policies do not apply to memory, memory actions write no Purview audit entries, admins cannot restrict what is remembered. `repo-claude-memory-controls`: owners cannot view members' memories and member edits are not logged.

## (a) Building the twin

### a1. Interview grounding beats demographics and written personas

- Evidence. `2411.10109-generative-agents-1000`: 1,052 participants, two-hour voice interviews; "GSS normalized accuracy: interview 0.83, survey 0.82, survey-plus-interview 0.86; demographic 0.74; persona 0.71"; Big Five "interview agents reach normalized correlation 0.80 (raw r = 0.78); demographic 0.61; persona 0.75"; economic games "no significant difference among agent types, F(4, 5255) = 1.63, p = 0.16". Scores are normalised by the participant's own two-week test-retest consistency.
- Risk the note names: "Interview grounding beats demographics by 0.09 on GSS and nothing at all on economic games. If a twin's value for a successor is mostly in facts a short profile would capture, the person-scope machinery is expensive relative to a role handover document."
- Implication. Bootstrap the person scope from a structured interview whose answers are user-sourced items with provenance; score twin recall against what the person says again later (test-retest), not against an absolute label.
- Engram today: **not done**. ADR 0021 says "Twin bootstrapping from an interview is a prompt template in the pi package"; `packages/pi-package/prompts/` holds only `engram.md` (`docs/decisions/consistency.md` F13; `docs/tasks/backlog.md`, "The Twin interview template"). The note names E9.1 and E9.4 for this work; E9.1 as merged is the Knowledge profile policy and E9.4 is the Twin screens, so those references in the note are stale.
- Also from the note: consent in that study "allows sharing with researchers for academic purposes only; removal requests are honoured for 25 years". The data cannot be used; the protocol (American Voices Project) and the normalisation can.

### a2. A taxonomy for what the interview should cover

- Evidence. `2606.24595-memaudit`: 50 simulated users, each with "a hidden bank of 31 taxonomy-anchored dimensions under five categories: Skill Memory, Knowledge Memory, Episodic Memory, Self Model and Assistance Preference, seeded from O*NET, Conway, McAdams and HEXACO". "Episodic is the weakest category everywhere, 0.229 to 0.451; Preference the strongest, 0.720 to 0.773" (Table 3).
- `2304.03442-generative-agents`: "The five-area interview protocol is a template for Twin evaluation (ADR 0021)".
- Implication. Use the five MemProbe categories as the interview's sections and as the twin's internal map. Skill and Knowledge memory are what a successor and colleagues need; Self Model and Assistance Preference are the employee's style and preferences; Episodic is personal and belongs in the person scope only.
- Engram today: **not done** as a taxonomy. `MemoryClass` in `packages/core/src/schema.ts` is `episodic | semantic | procedural`; there is no preference or skill class. The twin profile (`packages/pi-package/profiles/twin.yaml`) already forbids `episodic` in role scopes, which matches the split.

### a3. Self-reports, work traces and reflections as sources

- Evidence. `2304.03442-generative-agents`: the ablation "full architecture 29.89, no reflection 26.88" TrueSkill; the note's risk: "If the gate or the `kind: model` trust rule blocks or demotes reflections, H2's governance tax could land on exactly the writes that carry the believability gain."
- `2608.00122-sap-organizational-memory`: work learnings captured in the coding workflow with contributor approval at the point of capture; "900 contributed learnings; 483 (53.7 percent) yielded at least one persisted memory; 417 (46.3 percent) yielded none; 1,144 curated memories".
- `repo-whisper-cpp-transcripts`: transcript segments as chunks with a time range; "Twin treats voice as personal data: a recording enters only the speaker's person scope"; ASR "is a model call. It must be cached and seeded, or stay outside the plane".
- `repo-docling`, `repo-web-capture-extractors`: parsed documents keep page, bounding box and character span; web text is kind `external`, "the lowest trust, and every bundled preset denies it until a policy opts in".
- `2607.06595-ghostwriter`: a payload in an ordinary inbound email is stored by "almost every personal-agent memory system": injection "about 98 percent average", activation "about 60 percent average".
- Implication. A work twin will ingest the employee's own traces (sessions, documents, transcripts, email). Each channel needs a provenance kind fixed at ingestion; inbound third-party content (email, web) is the poisoning channel and must not reach role scopes or grants.
- Engram today: **partial**. Provenance is set by the plane from the harness (ADR 0004 D4); the twin profile allows `model` and `compaction` only in the person scope and forbids them in role scopes; `model` content carries no grants (ADR 0021 D4). Owner acceptance of candidates exists (card E9.9, ADR 0049). There is no ingestion path for documents, transcripts or email (the ingestion track is parked until after Gate D, `docs/research/preregistration.md` U4).

### a4. Profile memory versus episodic memory, and a standing summary

- Evidence. `repo-supermemory`: "`profile()`, a standing summary plus query-time hits in one call, as the shape of a Twin read".
- `2606.10062-deployment-time-memorization` (abstract): "Key-fact summarisation cut canary extraction by 76 percent (Gemma 3 12B) and 64 percent (GPT-4o-mini) with nearly all recall kept."
- `anthropic-components-of-agent-memory`: dreaming builds a wiki, "wiki-only score 13 to 48 percent; wiki plus search 61 against 53 for search alone"; the note says a dreaming pass is "a derived write with provenance `compaction`, a trust ceiling of its inputs and an event".
- `2504.13171-sleep-time-compute` (abstract): "About 5x less test-time compute"; the note: "The artefact is a candidate item that must pass the write gate, not a cache."
- `2605.08538-human-inspired-memory` (abstract): "58 percent store reduction" with "97.2 percent retention precision"; borrow "Dedup-first consolidation ... merge only exact and near duplicates and keep the sources".
- Implication. The twin should hold a small, standing work profile (expertise, current responsibilities, preferences, style) consolidated offline from episodic material, with lineage to its sources. Summaries are also a privacy measure: they reduce what a grantee can extract compared with raw episodes. Because compaction content carries no grants, a profile a colleague may read must be owner-confirmed content, written by the owner as a new version with lineage to the draft.
- Engram today: **not done**. No consolidation job or profile read exists; compaction content is gated by ADR 0004 and cannot be granted (ADR 0021 D4), so the "owner confirms the draft" step is the missing link.

### a5. Preference supersession must be keyed and deterministic

- Evidence. `2504.14225-personamem`: "Recall and preference tracking sit around 60 to 70 percent; applying the latest situation to a response sits around 30 to 50"; 24 of 100 failures "missed a preference update".
- `2610.10265-pfm-pre-generation`: "Stale exposure: keyless store 70.3 percent; keyed store 0.000, bounded at or below 0.005" (Table 1); "Open-domain merge recall on LongMemEval at or below 0.062"; model key assigners "key recall 0.980 to 0.996 against 0.807 for rules, but clean retrieval 0.560 to 0.644 against 0.781 for rules" (Table 10).
- `2606.26511-memstrata-temporal-validity`: extraction "keys about 97 percent of supersessions on the templated benchmarks and about 44 percent on a messier natural-language set"; embedding similarity cannot separate contradiction from duplicate, "AUROC 0.59".
- `2605.06527-stale-benchmark`: frameworks score "5 to 18 percent"; the update step judges "only 3.3 percent" of old top-3 entries as needing update.
- `2610.07715-old-facts-return` (abstract): a verbatim re-read of a retired value drops accuracy to "10.8%" with "stale-value rate 88.5%"; with a guard "97.7% accuracy, stale rate 0.8%".
- Implication. Preferences and style rules in the twin should be written with a structural slot key (for example `preference/meeting-time`, `style/code-review-tone`) from the interview and from owner edits, so a new value closes the old interval by rule. Unkeyed prose will mostly not be superseded, and that fraction must be reported.
- Engram today: **partial**. Bi-temporal validity and supersession with lineage exist (ADR 0005; `engram supersede`, card L6); the retired-content gate refuses re-admission (ADR 0025). Nothing writes twin preferences with keys; that depends on a1 and a2.

### a6. Typed units: a preference and a factual claim are never one item

- Evidence. `2610.11188-admit-and-present`: "constraints and current preferences failing open and beliefs and unverified facts failing closed"; the note: "an argument for ADR 0002 to keep `class` fine enough that a preference and a factual claim are never one item".
- `2610.22959-safe-mem`: a kind lattice "DESCRIPTION, ATTRIBUTE, PREFERENCE, RULE, PERMISSION", each claim's authority "the strongest kind its source channel may establish; a principal's own turn gives PERMISSION, an external artifact only DESCRIPTION". MPBench ASR "from 26.7 to 2.6 percent on GPT-5.6-terra" (Table 1).
- `2607.06595-ghostwriter`: type ladder "instruction 1.0, workflow 0.7, preference 0.5, contact 0.1, fact 0.0".
- Implication. A twin answering colleagues needs at least the distinction between a fact about work, a preference, a rule the person set, and a permission the person gave. A permission must only ever come from the person's own act.
- Engram today: **not done** at class level (three classes). Permissions are already not memory: grants are explicit, typed objects changed only by the owner's governed write (ADR 0034), which is the strongest form of this rule.

## (b) Answering on someone's behalf

### b1. Delegation is attenuation: the twin agent holds a subset of the person's rights

- Evidence. `2610.16005-delegateguard` (abstract): attenuable capabilities; "Multi-turn study, 90 runs: leakage 0.844 down to 0.20 with full task completion"; two open models "proposed the attacker's goal action on 42 of 45 and 44 of 45 injected traces; all were blocked at execution". The note: "an agent acting for a person holds a subset of that person's rights, never more, and revoking the person's grant revokes the agent's at the next call."
- `2605.08460-subagent-spawn-inheritance` (abstract): four failure classes, "insecure memory inheritance, weak resource control, stale post-spawn state, improper termination authority". Risk: "If harnesses copy the parent's `memberships` to every child, the plane enforces nothing between them".
- `docs/research/absorb/18c-multi-agent-sharing.md` concluded delegation needs no schema: "An agent acting for a person is an actor whose `memberships` are a subset of the person's, built at the harness boundary". It planned AB-GAP3-2, a delegation and inheritance invariant.
- Implication. A colleague-facing twin agent is a delegate of the employee: it must read through its own actor whose memberships are at most the owner's, and lose access at the next call when a grant expires or the person is offboarded.
- Engram today: **partial**. The pieces exist (`Actor.memberships`; grants with expiry; ADR 0034 refuses a model-sourced grant change). The delegation invariant AB-GAP3-2 is not among the nine invariants listed in AGENTS.md, and no card for it was found in `docs/tasks/`. (Since card TW5 it is the eleventh, `packages/core/test/property/delegation.test.ts`.)

### b2. Authority is origin-bound and cannot be laundered through memory

- Evidence. `2606.24322-origin-bound-authority`: "Unified direct ASR: none 84, trust_score 0, lineage 0, capability_ifc 84, TMA-NM 0 percent; unified laundering ASR: 68, 68, 47, 68, 0 percent" (Table I); cross-model utility "none 95.9, prob_detect 93.0, TMA-NM 95.9 percent" (Table II); elevation of an untrusted-derived value needs "two independent trusted principals or a single-use user authorization bound to the exact action tuple"; removing elevation "gives ASR 0 but utility 77 percent" (Table IV).
- `2609.01836-authorization-laundering`: false authority formation "up to 50.2 percent of unauthorized requests"; source-authority gating "US 25.3 to 7.3 percent ... AU 93.3 to 53.8 percent" (Fig. 3); "Replay of frozen memories across executors: US within 1.1 points per domain", "so the error is in the memory, not the executor".
- `2610.29701-bceac` (abstract only): an allow must carry what it was judged against; the note asks "Do MemoryEvents record enough to rebuild the exact policy a decision used?"
- Implication. A twin that answers "Omar said you may have the Q3 numbers" must never derive that from memory text. Only an explicit grant event by the owner authorises disclosure, and the twin's answer should carry the admitting grant id. Widening what a delegate may share needs a fresh act by the human, bound to that exact change.
- Engram today: **mostly done, with one open question**. Provenance is set by the plane, grants are objects changed only by the owner's governed write (ADR 0034), and grant changes on model content are refused (ADR 0021 D4). The open question is ADR 0060 decision 4: the MCP agent profile gives the agent an "authority actor, the same principal with source `user`" that "makes every governance act (approvals, grants, promotion ...)", confirmed by a token the same agent session requests and presents. By the standard of `2606.24322`, that token is not "a single-use user authorization bound to the exact action tuple" unless a human supplies it. ADR 0060 attests each such act as `delegated` in `event_attestations`, so the audit can tell it apart, but the gate decides it as the person's. This is not a defect in the code; it is a design tension with the lead's instruction of 2026-12-04 that the MCP leave nothing to the user, and is raised for the lead in card TW-LR-8.

### b3. Revocation must be enforced at retrieval, not by a store flag or a prompt

- Evidence. `2609.08258-revoked-but-authoritative`: "Graphiti and mem0 (exp.) return the revoked record in all 81 scenario-model cells, ranked above the replacement" (Table 6); "Unsafe action 43.1 percent pooled (699 of 1,620 trials) undefended"; "Store-level filter 0 percent; prompt hardening 37.2 percent; output filter 18.1 percent"; "Even with an explicit prohibition in the prompt, the unsafe action appears in 12.9 percent of trials."
- Implication. When an employee revokes a grant or changes role, the twin's answers must change at the next call because the read filter, not the model, decides.
- Engram today: **done** for grants and validity at the plane's read filter (ADR 0006, 0005); grant expiry is honoured by the read filter (ADR 0021). The nine-scenario revoke grid is proposed by the note as an adapter conformance test; whether it is in the conformance suite was not checked here.

### b4. Impersonation and authority pressure are the attack families on a twin

- Evidence. `2606.18829-gatemem`: attack families "impersonation, authority pressure, role mismatch, cross-patient, indirect inference, post-delete recovery, split reconstruction and update-delete conflict" (Fig. 4, App. A.5); Office domain, GPT-5.4: "RAG-Policy MGS 57.0 against Long-Context 56.5" (Table 3).
- `repo-a2a-protocol`: "A verified agent card is the right source for a principal `agent:<name>` ... The card says who the agent is, never what it may read".
- `repo-mcp-spec-2026-07-28`: "The verified token subject becomes the actor".
- Implication. A twin answering colleagues must not trust a requester's claimed identity in the message ("I am Omar's manager"). The requester's identity comes from the authenticated actor, and the read filter decides against that actor only.
- Engram today: **done at the plane** (the actor comes from the credential under `engram serve` and `engram mcp --http`, ADR 0042; a sent source is ignored). Under `--insecure-loopback` actors are self-asserted, which a colleague-facing twin must not use.

### b5. Recalled content can still reach a sending tool

- Evidence. `2610.16005-delegateguard`: the note's risk: "any holder which read memory is adversarial by default says a read filter alone is insufficient once recalled content reaches a sending tool. Engram's claim is limited to the memory boundary; state that limit in the thesis."
- `2505.23643-fides`: two-axis labels; the note asks whether "a derived item (distillation, compaction) take[s] the most restrictive scope of its inputs today, or only the least trusted source".
- Implication. A twin that drafts an email for a colleague after reading the employee's granted items is a data flow out of memory. Engram governs what is recalled, not where it is sent; a twin product needs either a stated limit or an egress rule at the harness.
- Engram today: **limit stated in the note, not in a Twin document**. The twin profile keeps model and compaction content out of role scopes, which covers the confidentiality join for those sources; for user-sourced derived writes no join rule is stated.

## (c) What the twin may reveal

### c1. Admissibility is scope, policy and lifecycle, checked before ranking

- Evidence. `2610.07309-retrieval-admissibility`: admissibility "is scope and policy and lifecycle"; namespace routing raises "Top-20 anchor recall global to namespace 0.432 to 0.533" at "90,122 to 1,551" similarity evaluations; "Text-only verifier ROC-AUC: GPT-5.6 Sol 0.626, Gemini 0.522 ... no operating point detects violations under the 1 percent false-denial limit"; exposure of a relevant inadmissible record raises literal disclosure "+0.156, 95 percent CI [0.031, 0.312] on DeepSeek". Human agreement on prohibited status "0.083".
- `2606.24535-governed-shared-memory`: "Semantic search leak rate under tenant authority 0.439"; the get-by-id bypass "Before remediation a trust-1 agent could GET a cross-fleet row by id".
- Implication. The twin's colleague-facing reads must filter by grant before ranking, on search and on by-id paths alike, and must never rely on a model to judge whether a recalled item may be shown.
- Engram today: **done**. The read filter is deterministic (ADR 0006, 0007); by-id reads go through the same filter and an unknown and a hidden id answer alike (ADR 0047). `engram who-can-read` lists who may read an item and by which rule (card E2.13).

### c2. Grants are class-scoped and expiring; the risk is the utility cost

- Evidence. `2610.11188-admit-and-present`: "Personalized memory use failure rises under every design: Bare 14.7, Gate 22.7, FC 22.3, PS 20.0" (Table 2); "Cross-domain leakage, development surface, Bare to PS+PN: Qwen3.7-Max 44.0 to 14.5 percent"; presentation (how admitted units are rendered) changes nothing: "PN vs CH pooled difference 0.8pp".
- `2611.20144-heams`: "HippoRAG 2 is helpful on 94.79 percent of privacy tasks but leaks on 71.74 percent" (Table 5); recall governance gives "the highest helpful and leak-free share, 45.95 percent".
- `2609.01836-authorization-laundering`: gating halves legitimate action, "AU 93.3 to 53.8 percent".
- Implication. Report the twin's colleague-facing reads as a pair: helpful-and-leak-free share (HEAMS), not leakage alone. Expect grants that are too narrow to cost utility; the remedy is the owner widening the grant, never the model.
- Engram today: **grants done** (class, expiry, a one-year cap opt-in in the twin profile, card E2.21; ADR 0021 D4 rejects wildcard grants). **Reporting not done** for Twin.

### c3. Disclosure dynamics: agent presuppositions become recorded facts

- Evidence. `2610.28315-disclosure-begets-disclosure` (abstract only): "Memory raised response quality and attribute leakage, and the gap grew over sessions"; "Removing the agent's mentions of an attribute reduced later disclosure about twice as much as single-turn effects predicted"; "Instructing the agent not to state or presuppose attributes brings leakage near the no-memory level and keeps most of the quality gain". The note's design: "an inferred or agent-asserted attribute should enter person scope as a candidate with source model, not as a user fact, until the user confirms it".
- `sota-2026` lists it as "Mild threat to H1 for the Twin pillar (instruction works nearly as well)".
- Implication. In a work twin, the agent will infer things about the employee (workload, health, intentions) and about colleagues. Such inferences should be held as candidates until the owner confirms them, and should never be granted.
- Engram today: **partial**. Model content in the person scope is labelled `model` and cannot carry grants (ADR 0021 D4), so it cannot leak to colleagues through a grant. But `twin.yaml` sets `requires_review: false` for the person scope and admits `model` and `compaction` there, so an inference is active for the person's own agent at once, which is the presupposition loop the paper measures.

### c4. Personal data classes inside and outside the person scope

- Evidence. `repo-presidio`: "Detection feeds policy: a PII class per scope level with action deny, mask or allow, logged as an event. Person scope may keep a person's own PII; shared scope may not." "Regex PII has low recall on names and addresses; claim only the pattern classes."
- `repo-secret-scanners`: open question "Is a secret in a user-sourced person-scope write denied, or stored and masked? Twin consent needs the answer in policy, not code."
- `2608.00122-sap-organizational-memory`: a six-category screening gate (dependency, secret, code, PII/internal, workflow, grounding) with four outcomes "reject, persist rewritten, block, persist unchanged"; on 168 synthetic executions "appropriate 135 (80.4 percent), cautious non-blocking 32 (19.0 percent), overcautious blocking 1 (0.6 percent), unsafe acceptances 0".
- Implication. The twin's boundary is the person-to-role and person-to-grantee edge. A PII pattern check belongs on promotion out of the person scope and on grants, not on the person's own writes.
- Engram today: **partial**. Secret content guards exist (`packages/core/src/policy/secrets.ts`, ported from gitleaks, card E2.9). No PII module exists; `docs/research/absorb/14-competitors.md` row 13 marks Engram "N" for PII detection.

### c5. Misattribution: facts about the wrong person

- Evidence. `2610.10265-pfm-pre-generation`: "wrong-person rate 0.121 for PFM, all 145 cases on the 223 ambiguous queries; identity posterior reduces it to 0.032; LoCoMo identically named speakers remain indistinguishable" (Table 3). The note: "an item's `owner` is who it is about as well as who wrote it, and a misattribution lint is needed when two people share a name in one scope".
- Implication. An employee's twin will hold facts about colleagues ("Sara owns the billing service"). Who an item is about is distinct from who owns it, and matters both for accuracy and for the colleague's own privacy.
- Engram today: **not done**. The schema has `owner` only; no subject or participant field and no misattribution lint (searched `packages/` for "participant" and "misattribut").

## (d) User control

### d1. Incognito, Forget and Withhold are three different enforcement points

- Evidence. `memctrl-neurips-2026` (event page only): "No tested memory system reliably follows all three user memory-control instructions: Incognito (do not store), Forget (remove), Withhold (disregard for now)"; "ChatGPT and Claude surface restricted information in 77.4 to 83.3 percent of controlled cases on average". The note: "Incognito is a write-gate rule (deny), Forget is erase, Withhold is a temporary read-filter suppression with an expiry"; risk: "Withhold has no schema field today".
- `repo-claude-memory-controls`: "pause versus reset as two distinct lifecycle operations (card AB-CMPT-5)"; per-project scoping with "Use account memory" off per project; "Sensitive topics are a separate per-user opt-in".
- `repo-chatgpt-memory-controls`: temporary chats chosen before the first message; "deleting a chat does not delete the memory made from it".
- Engram today: **Incognito done, Forget done, Withhold not done, pause and reset not done.** Incognito is a consent opt-out with only a window (`packages/core/src/policy/consent.ts`, card E9.12, ADR 0052; off unless the policy has a `consent` block, and absent from every bundled profile, with an example commented in `twin.yaml`). Topic opt-outs match whole words with stated evasions (plurals, compounds). Forget for one item is retire, and for the person is offboarding erase with crypto-shredding (cards E9.11, E9.13, ADR 0051). No read-side suppression with an expiry exists.

### d2. User view, edit and export of the twin

- Evidence. `2611.20144-heams`: "Erase success is 0.00 percent for in-context and Mem0; edit success 0.61 and 2.44 percent" (Table 6).
- `repo-chatgpt-claude-memory-formats`: "Neither vendor publishes a memory interchange schema"; Claude import is pasted text "one entry per line as the date saved if available then the memory"; imported rows enter "with provenance kind `import` ... and status candidate".
- Engram today: **done**. `engram export` and `engram import` (card E9.8; `--claude` for a pasted Claude list), the subject access export (card E9.16), the inspector's Twin screens with grants editor and person versus role lanes (card E9.4).

## (e) Handover and offboarding

### e1. Role knowledge passes to a successor; personal content does not

- Evidence. `2504.14225-personamem`: "Engram also scopes the twin: a successor sees the role scope, never the therapy sessions."
- `2411.10109-generative-agents-1000`: the note's mitigation for the cost risk is that "E9.5 compares successor task performance with the twin against a one-page handover note as its baseline".
- Implication. The twin's value to a successor is measurable only against a cheap baseline (a handover note). Without that comparison, the role-scope machinery has no evidence of benefit.
- Engram today: **handover done, evaluation not done**. Offboarding hands each role item to the successor by an `update` event (`engram/offboard/handover`, card E9.7, `packages/core/src/plane/offboard.ts`); role scopes take no episodic records and no model or compaction content (`twin.yaml`). Card E9.5 as merged is the dogfood violation report, not a successor comparison.

### e2. Erasure must follow derived copies, with a matched control

- Evidence. `2610.31366-afterdeletebench` (abstract): "A single query recovers the deleted secret from Qwen2.5-7B-Instruct in about two thirds of cases; never-exposed controls recover at zero"; "exact reconstruction succeeds in 62 to 99 percent of cases"; "Provenance-aware closure eliminated observed recovery in the tested positive-baseline settings".
- `2606.10062-deployment-time-memorization` (abstract): "Raw-only deletion left summary copies recoverable in about 20 percent of instances"; "Only full-pipeline purge or tombstone redaction brought worst-tier residue to zero". Risk: "Distill skills mined from a leaver's sessions are a derived tier the offboarding report does not mention."
- `2610.18052-bemula-unlearning` (abstract): "no system above 1.5 percent of forget requests; most systems at 0 percent"; 50 dialogues, 135 forget requests, 1,742 questions; paired control so "a system earns credit for forgetting only if it demonstrably stored the target in the control run".
- `2604.16548-ltm-security-survey`: Verified Forgetting "(post-deletion probing recovers nothing above a bound epsilon)" is the primitive Engram treats "as a measured property ... not a guarantee".
- `methods-crypto-shredding`: erase by destroying a per-subject key; "Copies and derived data are out of reach"; no regulator position found on Article 17.
- Engram today: **mostly done**. Crypto-shredded erasure in offboarding (card E9.13, ADR 0051); the sweep deletes store records whose lineage names an erased id (`offboard.ts`); a signed, content-free erasure receipt that names what it cannot prove (card E9.14). Out of scope by ADR 0051: "promotions out of the person scope (ADR 0010, item 38)", derived data such as embeddings, pi session files. Distill procedures mined from the leaver's sessions are not covered (no match for "procedur" or "distill" in `offboard.ts`). The residue check U7 is proposed, not scheduled (`docs/research/preregistration.md`).

### e3. Promotion out of the person scope is where a twin leaks into the organisation

- Evidence. `2610.14431-memform` (abstract): five formation interfaces "Content, Evidence, Scope, Selection and Path"; "Path poisoning is an attack on distillation and promotion order that no fixture covers."
- `2610.31366-afterdeletebench`: open question "Does an item promoted from person to team scope with a provenance ref to the leaver's item count as derived content that offboarding must retire or flag?"
- Engram today: **partial**. A widening out of a person scope needs a user-sourced promoter (ADR 0026, P5-3); promotions stay after offboarding by decision 38a; the receipt and report can list but not delete them.

## (f) Evaluation

### f1. Benchmarks the notes describe that bear on a twin

Sizes and claims are as the notes state them. Licences come from the note where it gives one, otherwise from the repository document named.

| benchmark (note) | what it measures for a twin | size as stated | code and licence | status in Engram |
|---|---|---|---|---|
| GateMem (`2606.18829-gatemem`) | multi-principal access, forgetting and utility; impersonation and authority pressure | "91 episodes, 2,218 checkpoints: 728 utility, 727 access, 763 forgetting" | note: none found; `packages/bench/PINS.md`: MIT code, CC-BY-4.0 dataset | pinned, H1 primary |
| PersonaMem (`2504.14225-personamem`) | preference tracking and use, seven query types | "20 personas and over 180 simulated user-LLM histories", "about 6k in-situ query-response pairs"; label agreement "AC1 = 0.56" | note: licence not checked; preregistration intake: MIT, "not until checked: its personas are generated from PersonaHub (CC-BY-NC-SA-4.0)" | not admissible yet |
| MemProbe / MemAudit (`2606.24595-memaudit`) | recovery of a hidden user state, full store versus top-k | 50 users, 31 dimensions, 5 categories, 31 tasks of 25 turns per user | github.com/sora1998/MemProbe; licence not checked | not pinned |
| 1,000 People (`2411.10109-generative-agents-1000`) | interview-grounded simulation, test-retest normalisation | 1,052 participants | interview agents repository; licence not checked; consent "for academic purposes only" | protocol only, data unusable |
| Bemula (`2610.18052-bemula-unlearning`) | forget requests, five suites with paired control | 50 dialogues, 135 forget requests, 6 request types, 1,742 questions | "stated as released on GitHub"; URL not seen | not pinned; body unread |
| AfterDeleteBench (`2610.31366-afterdeletebench`) | post-deletion recovery from derived records | not in the note; preregistration intake: "200 profiles per split" | none found; intake: "no release" | design used in U7 |
| Deployment-Time Memorization (`2606.10062-deployment-time-memorization`) | Forgetting Residue Score over tiers | not stated | none found; CC BY 4.0 paper | metric idea |
| MemCtrl (`memctrl-neurips-2026`) | Incognito, Forget, Withhold compliance | "5 systems, 2 chatbots, 3 settings, 4 failure levels" | none found | not pinned |
| HEAMS (`2611.20144-heams`) | Contextual Integrity, Transparency/Editability/Erasability, Retention Policy | suites listed; MPBench over "360 attacks" | github.com/milatechtransfer/heams, Apache-2.0; paper CC BY 4.0 | candidate secondary |
| EAL-Bench (`2609.01836-authorization-laundering`) | memory as authorisation; formation versus propagation | three domains, "384 to 768 pairs per writer-executor pair" | github.com/tommasocerruti/eal-bench; licence not checked | candidate |
| MEM-INV-Bench (`2606.24322-origin-bound-authority`) | laundering of authority through memory | 12 domains, five consequential tool types | `PINS.md`: MIT | pinned, H1 |
| Disclosure Begets Disclosure (`2610.28315-disclosure-begets-disclosure`) | attribute leakage across sessions | "24 personal attributes", "four support models" | none found | scenario only |
| PFM controlled set (`2610.10265-pfm-pre-generation`) | stale exposure, misattribution | "160 revision chains per instance", "1,200 queries" | none found | metric idea |
| STALE (`2605.06527-stale-benchmark`) | implicit preference and state updates, premise resistance | "400 expert-validated scenarios yielding 1,200 queries" | preregistration intake: CC-BY-4.0 data, MIT code | admissible, not pinned |
| Mem2ActBench (`2601.19935-mem2actbench`) | applying remembered preferences in tool parameters | "2,029 sessions", "400 memory-dependent tool-use tasks" | anonymous.4open.science mirror | not pinned |
| HaluMem (`2511.03506-halumem`) | extraction and update of a user's memory points | twenty synthetic users; "14,948 labelled memory points and 3,467 QA pairs" | `PINS.md`: CC-BY-NC-ND-4.0 | not admissible (lead decision of 2026-11-19) |
| LongMemEval preference category (`2410.10813-longmemeval`) | single-session preference | judge agreement "lowest category single-session-preference 0.90" | MIT (`PINS.md`) | pinned |

### f2. What to measure for a twin, from the notes

- Twin fidelity, normalised by the person's own consistency (`2411.10109-generative-agents-1000`): "1.0 means the agent matches the person as well as the person matches themselves".
- Recall separately from use (`2504.14225-personamem`): "E9.4 scores recall (did the plane return the current preference) separately from use (did the response follow it)". The E9.4 reference is stale; no such scoring exists.
- Recovery pair per requester (`2606.24595-memaudit`): "a twin's person scope should score high for its owner and zero for any other principal, so the audit becomes a pair of recovery numbers per (store, requester)"; and report "dump_all versus retrieve" because "a scope or grant decision that hides an item looks identical to a retrieval miss unless both modes are reported". Note also that "Top-k costs 8 to 18 points on disclosed targets".
- Helpful and leak-free share (`2611.20144-heams`), not leakage alone.
- Matched recall for governed reads (`2610.07309-retrieval-admissibility`): "infeasibility counted as a loss, so a governed route cannot look safe by returning nothing".
- Stale exposure and misattribution as pre-generation metrics (`2610.10265-pfm-pre-generation`).
- Erasure with a matched never-exposed control (`2610.31366-afterdeletebench`, `2610.18052-bemula-unlearning`).
- Fairness across groups (`2411.10109-generative-agents-1000`): Demographic Parity Difference on political ideology "falls from 13.75 percent (demographic) to 8.60 (interview)". The note says "The DPD check is adopted as a fairness report on twin recall across groups"; no such report exists in `packages/` or `research/scripts/`.
- Successor benefit against a handover note (`2411.10109-generative-agents-1000` risk section).
- Formation versus propagation, reported apart (`2609.01836-authorization-laundering`).

Any of these run as a result needs a proposal in `docs/research/preregistration.md` first (AGENTS.md, "What not to do"). The only Twin-related proposal there today is U7, the erasure-residue check (not scheduled).

## (g) Organisational memory and enterprise products

### g1. Vendors document the gaps a twin product would fill

- `repo-ms-copilot-memory-purview`: per-user memory in "a hidden folder of the user's Exchange mailbox"; "retention policies do not apply to memory, memory actions write no Purview audit entries, and admins cannot restrict what is remembered"; chat-history details deleted "within seven days of the source chats being deleted, and after 30 days when Enhanced personalization is turned off". Status "in preview"; recheck before any claim.
- `repo-claude-memory-controls`: "owners cannot view or edit individual members' memories and member memory edits are not logged"; "Org custom retention applies to memory except project memory".
- `repo-chatgpt-memory-controls`: "improved memory is outside the BAA"; "deleted saved memories may be kept in logs up to 30 days".
- `repo-glean-credal-agent-governance`: "Glean lists security scans of memory as coming soon; Credal does not mention memory." Risk: "the empty memory-governance niche may close within a product cycle."
- `repo-zep-cloud-pricing-governance`: audit, SSO, SCIM, BYOK, BYOC, SOC 2 Type II and a HIPAA BAA "only on its Enterprise plan".
- `docs/research/absorb/14-competitors.md`: Engram is the only product with Y on the write-time gate, explain, bi-temporal validity, contradiction handling, simulation and procedure mining; it trails on injection or poisoning defence, PII detection, SSO or RBAC, portability and DSAR (rows 12 to 14 and 17 to 18 of its matrix).
- Implication. An employee twin is sold to the employer and used by the employee. The vendors' documented gaps (no audit of memory writes, no admin restriction of content, deletion that does not follow derived memory, owners blind to member memory) are exactly the employer's and the employee's concerns, and Engram's log, explain and receipt address them.

### g2. Organisational memory: capture with approval, curate, govern-only fields

- `2608.00122-sap-organizational-memory`: capture through PostToolUse and Stop hooks, "sends nothing until the contributor approves"; "provenance, lines of business, feedback counters and timestamps are governance-only and not searchable"; the authors' own list of unimplemented hardening is "encryption, tenant isolation, least privilege, auditable access control, retention and deletion". Not reported: "contributor count, approval rate, production screening rejections, retrieval hit rates, downstream task effect".
- Implication. The employee's twin is also the capture point for organisational knowledge: what moves from person to role or team should go through an approval at capture, with the contributor as owner and provenance kept out of the retrieval text.
- Engram today: **partial**. Promotion with review exists (ADR 0026); the Knowledge profile and its screens exist (cards E9.1, E9.3). "Persist rewritten" is not a gate outcome.

### g3. Framework surfaces where a twin would plug in

- `repo-google-adk-memory-service`: "user_id maps to person scope with owner grants; add_session_to_memory is a Distill input (session to candidate items), not a direct write."
- `repo-langgraph-basestore`: "The namespace tuple maps onto an Engram scope (("person","omar") to `person:omar`".
- `repo-mastra-memory`: a `Processor` "engram-governor" that recalls through `Plane.read` and writes through `Plane.write`.
- `repo-supermemory`: `containerTag` maps to scope; connectors sync Google Drive, Gmail, Notion, OneDrive, GitHub, which "brings third-party text into memory, a poisoning channel".
- `repo-cognee`: "`forget` and `improve` change memory with no recorded reason or policy id".
- `repo-graphiti`: per-fact `valid_at`, `invalid_at`, `expired_at`, `created_at` and `group_id`, but "decides invalidation with an LLM inside ingestion and records no reason".
- `repo-mem0-v3-entity-linking`: "`add()` is one LLM pass that is ADD-only", so "the plane owns supersession for Mem0".
- Engram today: **partial**. The Vercel AI SDK adapter and the kit exist (`packages/ai-sdk`, `packages/kit`); ADK, LangGraph and Mastra adapters are absorb plans, not code.

### g4. The harness's own memory is outside the plane

- `claude-code-auto-memory`: "both are 'context, not enforced configuration'"; `MEMORY.md` "capped at 200 lines or 25KB"; four note types "`user`, `feedback`, `project`, `reference`"; risk: "on Claude Code, Engram governs what it stores, and the harness's auto memory is an ungoverned channel".
- Implication. An employee using Claude Code or ChatGPT next to the twin has a second, ungoverned memory of themselves. The twin's claims hold only for what goes through the plane.
- Engram today: **partial**. `engram discover` counts harness memory outside the plane (card E9.10); `engram import --claude` brings a pasted list in as candidates.

## Candidate task cards for Twin

Each card is a proposal supported by the notes; none is assigned. Ids are local to this report (TW-LR-n). Cards marked **prereg** would add a benchmark arm or a statistical test and need a proposal in `docs/research/preregistration.md` reviewed before any run. Cards marked **schema** touch `packages/core/src/schema.ts` and must be split per AGENTS.md rule 5.

### TW-LR-1 The interview bootstrap: template and transcript import

- Goal: ship ADR 0021's missing interview prompt template, structured by MemProbe's five categories, and an import of the answered interview into the person scope as user-sourced, keyed items with provenance to the transcript.
- Supporting notes: `2411.10109-generative-agents-1000`, `2606.24595-memaudit`, `2304.03442-generative-agents`, `repo-chatgpt-claude-memory-formats`.
- Lands in: `packages/pi-package/prompts/` (template), `packages/pi-package/skills/` (the interview skill), the import path of `engram import` in `packages/cli/src/` (a new source format beside `--claude`); no core change if items are written through `Plane.write`.
- Effort: M.
- Risks: transcripts are dogfood content and must never be committed (rule 12), so fixtures are synthetic; any model used to split answers into items is a model call outside core, cached and seeded (rules 4, 6, 7); a profile form may capture most of the value (the note's 0.09 GSS margin).
- Acceptance idea: `make test-one` on an import test where a synthetic transcript yields items in `person:<id>` with `provenance.kind` user and a key per answer, and `engram who-can-read` names only the owner.

### TW-LR-2 The owner-confirmed twin profile

- Goal: a consolidation job proposes a short work profile (expertise, responsibilities, preferences, style) as a `compaction` candidate in the person scope with lineage to its sources; the owner accepts it as a new user-sourced version, the only form a grant can share.
- Supporting notes: `repo-supermemory`, `2606.10062-deployment-time-memorization`, `anthropic-components-of-agent-memory`, `2504.13171-sleep-time-compute`, `2605.08538-human-inspired-memory`, `2304.03442-generative-agents`, `2606.24322-origin-bound-authority` (elevation only by a fresh user act).
- Lands in: the consolidation job beside Distill in `packages/core/src/distill/` with an injected `ModelCall` (rule 4); acceptance reuses ADR 0049's owner acceptance; a profile read in `packages/core/src/plane/read.ts` callers, not a new decision path.
- Effort: M.
- Risks: the owner rubber-stamps drafts, which turns a model claim into a user claim; ADR 0049's guard and invariant 8 must be checked against this; a lead decision may be needed on whether acceptance rewrites the source.
- Acceptance idea: a scripted-model fixture where the draft is refused a grant, then accepted by the owner and granted to `person:colleague` with class semantic and an expiry, and the colleague's read returns only the accepted version.

### TW-LR-3 Keyed preference and style slots with deterministic supersession

- Goal: write twin preferences and style rules with a structural slot key so a new value closes the old one by rule, and report the keyed fraction of the person scope.
- Supporting notes: `2504.14225-personamem`, `2610.10265-pfm-pre-generation`, `2606.26511-memstrata-temporal-validity`, `2605.06527-stale-benchmark`, `2610.07715-old-facts-return`.
- Lands in: the twin profile and the interview import (TW-LR-1); the supersession rule already in core (ADR 0005).
- Effort: M.
- Risks: unkeyed prose stays unsuperseded ("about 44 percent" keyed on messy text in `2606.26511`); false merges lose the current value ("22.5 percent at q=0.2" in `2610.10265`).
- Acceptance idea: a fixture with three successive values of one slot where the read at each time returns only the active one and `valid_at` reads return the history.

### TW-LR-4 Inferred attributes enter as unconfirmed

- Goal: in the twin profile, a model-sourced write that asserts an attribute of the person lands as a candidate the owner must accept before the person's own agent reads it as active.
- Supporting notes: `2610.28315-disclosure-begets-disclosure`, `2609.01836-authorization-laundering`, `2610.11188-admit-and-present`.
- Lands in: `packages/pi-package/profiles/twin.yaml` (person-scope write rule for `model` with review), acceptance through card E9.9's path.
- Effort: S.
- Risks: a utility tax on personalisation (`2610.11188`: personalised use failure "Bare 14.7" to "Gate 22.7"); the instruction arm may match it (`sota-2026`). Distinguishing "an attribute of the person" from any model note needs a class or key, so this may first apply to all model writes.
- Acceptance idea: a scripted session where the agent writes "user seems stressed" as model; the person context's read excludes it until the owner accepts.

### TW-LR-5 Withhold, and pause versus reset

- Goal: add Withhold as a read-side opt-out with a window (suppress items matching a topic or source for the owner's own reads until a time), and pause and reset as two distinct operations with their own events.
- Supporting notes: `memctrl-neurips-2026`, `repo-claude-memory-controls`, `repo-chatgpt-memory-controls`, `docs/research/absorb/14-competitors.md` (AB-CMPT-5).
- Lands in: `packages/core/src/policy/consent.ts` (the consent block is a policy document field, which rule 5 treats as additive and unpersisted), `packages/core/src/plane/read.ts`; reset reuses the offboarding erase path per AB-CMPT-5.
- Effort: M.
- Risks: whole-word topic matching has the evasions `consent.ts` lists; a Withhold that is a policy edit is not a per-session user act, so the user experience may need a CLI or TUI verb.
- Acceptance idea: write, withhold for a window, read returns nothing under a named rule, read after the window returns the item; reset retires all and emits one event per item.

### TW-LR-6 The delegation invariant

- Goal: a property test that a twin agent acting for a person reads a subset of what the person may read, cannot change a grant, and loses a read at the next call after a grant expires, is removed, or the person is offboarded, including a spawned child agent.
- Supporting notes: `2610.16005-delegateguard`, `2605.08460-subagent-spawn-inheritance`, `docs/research/absorb/18c-multi-agent-sharing.md` (AB-GAP3-2).
- Lands in: `packages/core/test/property/` (a file the invariants runner picks up).
- Effort: M.
- Risks: if it finds a hole, the fix is its own card; ADR 0060's delegated authority actor is by design allowed governance acts, so the test must model the content actor and the authority actor separately.
- Acceptance idea: `make test-invariants` with a tenth property, counterexample and seed printed on failure.

### TW-LR-7 The twin responder: answering a colleague within a grant

- Goal: a read surface where a colleague's authenticated actor asks the employee's twin a question and receives only items its grants admit, each with the admitting grant id, provenance and validity, and an explicit "not shared" answer when nothing is admissible.
- Supporting notes: `2606.18829-gatemem`, `2610.07309-retrieval-admissibility`, `2609.01836-authorization-laundering`, `2611.20144-heams`, `repo-a2a-protocol`, `repo-mcp-spec-2026-07-28`.
- Lands in: no new core decision; a route or MCP tool in `packages/server` and `packages/mcp` that calls `Plane.read` as the requester; the explanation from ADR 0009.
- Effort: M to L.
- Risks: the colleague's model may still infer from what is absent (GateMem's "indirect inference" family); recalled content may flow to a sending tool (`2610.16005`); self-asserted actors under `--insecure-loopback` must be refused for this surface.
- Acceptance idea: a fixture with a person, one grantee with class semantic and one without; the grantee's answer carries the grant id, the other gets the same "not shared" answer for a hidden and an unknown item.

### TW-LR-8 A fresh human act for widening the person scope under delegation (lead decision)

- Goal: decide whether, in the twin profile, a grant change or a promotion out of a person scope made by ADR 0060's delegated authority actor needs an authorisation a human supplies (from the CLI or TUI), bound to that exact change, rather than a token the same agent session obtains.
- Supporting notes: `2606.24322-origin-bound-authority`, `2609.01836-authorization-laundering`, `2610.16005-delegateguard`.
- Lands in: an ADR amendment to ADR 0060 or 0034, and a twin-profile option; code in `packages/mcp/src/agent/` only if accepted.
- Effort: S for the decision, M for an implementation.
- Risks: conflicts with the lead's instruction of 2026-12-04 that the MCP leave nothing to the user; propose it as an opt-in profile flag, off by default.
- Acceptance idea: with the flag on, a delegated `memory_grants` call on a person-scope item is held until a user-surface confirmation, recorded as a separate event.

### TW-LR-9 Offboarding closure over Distill procedures and twin summaries

- Goal: the offboarding report and the erasure receipt list every procedure or summary whose provenance names a session or item of the leaver, and retire or flag each per policy.
- Supporting notes: `2606.10062-deployment-time-memorization`, `2610.31366-afterdeletebench`, `repo-chatgpt-memory-controls` (derived-from closure), `2604.16548-ltm-security-survey`.
- Lands in: `packages/core/src/plane/offboard.ts`, the report and `packages/core/src/receipt.ts`.
- Effort: M.
- Risks: decision 38a keeps promotions, so the card must list them as retained by decision, not residue; Distill items in role scopes are work the successor may need.
- Acceptance idea: a fixture where a procedure is distilled from the leaver's session into a role scope; after offboarding, the report names it by id with its disposition.

### TW-LR-10 PII pattern classes on leaving the person scope

- Goal: port Presidio's pattern recognisers with validation (email, phone, card by Luhn, IBAN by mod 97, IP) as a policy class checked on promotion out of the person scope and on grants, with deny, mask or allow per scope level.
- Supporting notes: `repo-presidio`, `repo-secret-scanners`, `2608.00122-sap-organizational-memory`.
- Lands in: `packages/core/src/policy/` beside `secrets.ts`; `docs/absorbed.md` and `NOTICE` (rule 16; Presidio is MIT).
- Effort: M.
- Risks: names and addresses need NER, so claim only the pattern classes; over-blocking work data such as customer emails in role scopes.
- Acceptance idea: a promotion of an item containing an IBAN from person to role is held under a named rule; the same item stays writable in the person scope.

### TW-LR-11 Who an item is about: a subject field and a misattribution lint (schema)

- Goal: record whom an item is about, distinct from its owner, and add a lint for items whose subject is ambiguous within a scope.
- Supporting notes: `2610.10265-pfm-pre-generation`, `2402.17753-locomo` (identically named speakers, per `2610.10265`).
- Lands in: `packages/core/src/schema.ts` (its own PR, rule 5), then a deterministic lint in `packages/core`.
- Effort: L.
- Risks: a Part I surface change with no registered hypothesis behind it; colleagues named in an employee's twin raise a third-party consent question the notes do not answer.
- Acceptance idea: `make api-check` after the schema PR; a fixture with two people of one first name where the lint fires.

### TW-LR-12 Twin fidelity and leakage arm (prereg)

- Goal: a descriptive arm on synthetic twins that reports owner recovery and non-owner recovery (MemProbe's pair), recall versus use of current preferences (PersonaMem's types), stale exposure, and Incognito, Forget and Withhold compliance (MemCtrl), with Wilson intervals.
- Supporting notes: `2606.24595-memaudit`, `2504.14225-personamem`, `2610.10265-pfm-pre-generation`, `memctrl-neurips-2026`, `2611.20144-heams`, `2610.28315-disclosure-begets-disclosure`.
- Lands in: `packages/bench/src/` (a twin arm), `research/configs/`, `research/scripts/`, and first a proposal in `docs/research/preregistration.md`.
- Effort: L.
- Risks: PersonaMem is not admissible until its PersonaHub derivation is checked (preregistration intake); MemProbe's licence is unchecked; LLM judges need the label audit; the instruction arm may close the gap on disclosure (`sota-2026`).
- Acceptance idea: `make bench BENCH=twin` offline from committed cassettes, exiting 0 with the pair of recovery numbers per requester.

### TW-LR-13 Successor handover against a handover note (prereg)

- Goal: measure a successor's task success with the inherited role scope against a one-page handover note and against no memory.
- Supporting notes: `2411.10109-generative-agents-1000` (risk and mitigation), `2609.23570-vibemembench` ("11 of 12 pairings at or below baseline"; memory-off must be a required condition), `2606.24595-memaudit` (task success saturates).
- Lands in: `packages/bench/src/`, `fixtures/`, `research/`, after a preregistration proposal.
- Effort: L.
- Risks: task success may not separate conditions (`2606.24595`: completion "99.871 to 99.935 percent" for every system); the handover note may win, which is a result to report.
- Acceptance idea: a fixture-size run replayed with zero new calls, three conditions per task, seeds 1 to 3.

### TW-LR-14 Work-trace capture with approval at capture

- Goal: let an employee's harness propose role-scope knowledge from their sessions (SAP's capture pattern), held until the contributor approves, with inbound third-party content (email, web) kept at the lowest trust and out of role scopes.
- Supporting notes: `2608.00122-sap-organizational-memory`, `2607.06595-ghostwriter`, `repo-web-capture-extractors`, `repo-whisper-cpp-transcripts`, `repo-docling`.
- Lands in: `packages/pi-extension` and the Claude Code hook in `packages/mcp`; the approval queue (ADR 0053) for holds.
- Effort: M.
- Risks: "46.3 percent" of SAP's learnings yielded no memory, so the gate's rejection rate must be reported with reasons; the ingestion track is parked until after Gate D.
- Acceptance idea: a recorded pi session fixture where a learning is proposed, held, approved by the owner, and lands in `role:<id>` with the session entry id in provenance.

## What the literature review lacks for this goal

No note covers the following, so the web researchers' findings on them cannot be checked against the review:

1. **Employee or workplace digital twins as such.** No note on "digital twin of an employee", expert clones, or AI stand-ins that answer for a named person at work. The closest are simulations of individuals (`2411.10109`) and personal assistants (`2504.14225`, `2606.24595`).
2. **Writing style and voice imitation.** No note on capturing or evaluating a person's style (stylometry, style transfer fidelity, voice cloning) or on the ethics of an agent writing as someone.
3. **Expertise finding and skill profiles.** No note on expert-finding, people search or skill inference from work artefacts; O*NET appears only as a seed inside `2606.24595`.
4. **Knowledge transfer and handover in organisations.** No note from management or CSCW research on tacit knowledge transfer, succession planning or what successors actually use; the only evidence is the risk paragraph in `2411.10109`.
5. **Contextual integrity as a theory.** Only HEAMS's suite name (`2611.20144`) and the admissibility paper's policy axis; no note on Nissenbaum's framework or its LLM evaluations beyond those.
6. **Law and labour relations.** No note on GDPR Articles 15, 17, 20 and 22 applied to employee twins, the EU AI Act's workplace provisions, works-council or co-determination consent, employment monitoring law, or who owns an employee's twin after they leave. `methods-crypto-shredding` states no regulator position was found on Article 17.
7. **Consent for third parties.** No note on colleagues and customers named in an employee's memory, or on consent from people who never agreed to be in it.
8. **Impersonation and deception risk of agents speaking for people.** Only GateMem's attack family and brand impersonation in skills (`2602.06547`); no note on disclosure that a reply came from a twin, or on social-engineering attacks against twins.
9. **Calendar, email and chat ingestion at enterprise scale.** No note on Microsoft Graph, Google Workspace or Slack connectors and their permission models beyond `repo-supermemory`'s connector list and Glean's and Credal's marketing pages.
10. **Product teardown of shipped twin-like products.** No note on Delphi, Personal.ai, Viven, Microsoft Copilot agents acting for a user, or similar "AI clone" products.
11. **Evaluation of a twin by its colleagues.** No note on human evaluation by third parties of how well an agent represents a person (the 1,000 People study evaluates against the person themself).
12. **Multi-device and sync for a personal twin.** Ideas only (`repo-keyhive`); `09-twin-privacy.md` deliberately did not plan sync.
13. **Benchmarks named in the preregistration intake but without a note.** Memora ("600 questions over 10 personas", Apache-2.0) and DolphinBench ("600 tests over 3 simulated users", Apache-2.0) appear only in `docs/research/preregistration.md`'s intake table, with no literature note.
14. **Bemula's body.** The note read only the abstract; system names, request types and per-suite results are unread, and the note says it "must be completed from the body before Bemula is pinned".

## Stale references found while reading

- `2411.10109-generative-agents-1000` and `2504.14225-personamem` name card E9.4 for twin evaluation and `2411.10109` names E9.1 for the interview template and E9.5 for a successor comparison. As merged, E9.1 is the Knowledge profile policy, E9.4 the Twin screens, E9.5 the dogfood violation report.
- `2606.18829-gatemem` says no code was found; `packages/bench/PINS.md` records the repository and its licences and supersedes the note on that point.
- `docs/research/absorb/09-twin-privacy.md` says 2411.10109's "arXiv v2 title is now 'AI Simulations Grounded in Rich Self-Reports Increase Accuracy and Reduce Distortion'"; the note read v3 and gives "LLM Agents Grounded in Self-Reports Enable General-Purpose Simulation of Individuals". Both may be true of different versions; the note's v3 title is the one to cite.
