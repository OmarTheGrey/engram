# Prior surveys and SoKs: what each covers

Compiled 8 December 2026. Every statement below comes from a reading of the paper in this session. 2604.16548 was read line by line. The others were read by session agents from the arXiv HTML, or the PDF where the HTML was incomplete; their reports were checked against the text for the counts quoted here. "Does not" claims are made only where the full text was searched for the named terms. Section references are to the version read. The coded records are in `surveys.json`.

## 1. 2604.16548, Lin et al., "A Survey on Long-Term Memory Security in LLM Agents: Attacks, Defenses, and Governance Across the Memory Lifecycle"

**Version read.** v7, 5 December 2026: the arXiv HTML read in full, with Appendices A to G. The paper was first posted on 17 April 2026 and has seven versions; v6 was 20 November 2026. The arXiv comment calls v7 an "Expanded version of the EMNLP 2026 paper" that adds persistent representations, skill memory, authorisation changes and recovery. The comment names this table Table 4; the HTML prints it as the unnumbered table of Appendix G.

**Scope and framework.** The paper argues that writable, cross-session memory creates a new threat landscape marked by persistence, statefulness and propagation (Sec. 1). It organises attacks and defences on two axes (Sec. 2):
- six lifecycle phases: Write, Store, Retrieve, Execute, Share & Propagate, Forget & Rollback;
- four objectives: Integrity, Confidentiality, Availability, Governance. Governance is described as "a cross-cutting control objective rather than a fourth disjoint failure class".

Two further pieces sit on these axes:
- Defences are grouped as prevention, containment and recovery (Sec. 4).
- Table 1 rates twelve earlier surveys on three columns: Lifecycle, Benign Risk and Framework. Only this survey is marked explicit on all three. Chu (2026, arXiv 2604.23338) and SAVER (arXiv 2610.00093) are marked explicit on Lifecycle and Benign Risk and partial on Framework.

**Corpus and method.** Appendix C gives the method.
- **Search:** the original review searched ACL Anthology, ACM DL, IEEE Xplore, USENIX, OpenReview and arXiv, then traced citations.
- **Screening:** it "screened more than 200 candidates and retained approximately 90". The survey says itself that "exact query strings, search cutoffs, and item-level screening decisions were not archived".
- **Updates:** targeted updates on 23 and 30 October and up to 19 November 2026 added papers, with no counts given. The latest arXiv id it cites is 2611.21920.
- **Size:** the v7 bibliography has 133 entries by count.
- **Coding:** no coding protocol or agreement figure is given. The Limitations section calls the coverage "architectures and mechanisms rather than an exhaustive census".

**The five VMG primitives (Sec. 5, quoted).**
- **Write Authorization (WA)** "requires that every entry committed to long-term memory be attributable to an authenticated source and pass an explicit authorization check before consolidation, preventing untrusted external content from entering memory as if user-endorsed".
  - Eq. (1): for every m in M_t, src(m) ≠ ⊥ and auth_W(src(m), m, t_w(m)) = 1. The check is "an evaluated policy predicate, not a self-reported approval flag".
- **Provenance Visibility (PV)** "requires that every memory entry carry a queryable, lineage-complete provenance record tracing back to its originating write event through any intermediate summarization or merging steps, enabling post-breach attribution and forensic analysis".
  - Eq. (2): Queryable(m) ∧ LineageComplete(m).
- **Principal-Scoped Retrieval (PS)** "requires that the retrieval function return only entries whose current authorized scope includes the querying principal, restricting cross-principal disclosure through retrieval".
  - Eq. (3): R(q, π, M_t) ⊆ {m : π ∈ scope(m)}.
- **Rollbackability (RB)** "requires retained recovery points sufficient to restore memory under current erasure and access-control constraints, supporting recovery after a successful attack".
  - Eq. (4): L(rollback(M_t, t_0)) = P_t(L(M_{t_0})) for every declared recovery point t_0.
- **Verified Forgetting (VF)** "requires a specified bound on post-deletion exposure of target content within declared memory substrates, access channels, and probing distributions".
  - Eq. (5): Pr[Expose_X(q, F_X(M_t)) = 1] ≤ ε for every target X, with ε fixed before testing.

Eq. (6) defines ε-VMG as the conjunction of all five. Two further pieces support the predicates:
- **Utility:** an acceptance condition requires U_D ≥ u_min > U_D^∅ against a run with memory disabled (Sec. 5, "Useful service under these constraints").
- **Tests:** Appendix D operationalises each predicate as a test, and Table 3 gives a threat, a control direction and a metric for each.

**How it treats controls and evidence.**
- **Coding:** controls are placed by phase and objective. They are never coded by who makes the decision (deterministic code against a model) or by what evidence the decision reads. The text has no such axis, and "deterministic" occurs only for replay assumptions.
- **Pooling:** effects are not pooled. Table 2 states that success rates "retain each work's protocol and denominator and are not directly comparable".
- **Instruction against enforcement:** nothing compares a policy given to the model as instruction with the same policy enforced. Searches for "prompt-only", "warning", "overhead" and "confidence" each found 0 hits.
- **Evaluation practice:** it gives comparison conditions for 11 studies (App. G) and asks for matched clean and edited states, never-exposed controls and authorised-workload utility (Sec. 6, App. D). It does not audit the primary papers' baselines, seeds or judges.

**Open problems.** Its stated open problems are:
- gaps in provenance infrastructure, cross-principal propagation and post-deletion verification (Sec. 6);
- how an agent should use history after a fact, permission or representation changes, with a three-branch membership-change test proposed but not run (Sec. 5);
- following repaired systems through later updates (Sec. 6).

**Not covered (checked).** 0 hits each for "stale", "contextual integrity", "tenant" and "decision log". Freshness appears only as superseded policy (Sec. 4, Sec. 5). Appendix E discloses that the authors also wrote MemOS and other cited systems.

## 2. 2602.20867, Jiang et al., "SoK: Agentic Skills: Beyond Tool Use in LLM Agents"

**Version read.** v1, 24 February 2026; full text.

**Scope and framework.**
- Skills are defined as S=(C,π,T,R) and called "the procedural memory of the agent" (Sec. II-A, II-C).
- It organises skills by a seven-stage lifecycle (Sec. IV), seven design patterns (Sec. V) and a representation by scope taxonomy (Sec. V-J).

**Corpus and method.**
- **Search:** six databases, seven keyword queries and four seed papers (Sec. III-A).
- **Screening:** about 180 candidates, of which 65 were retained and 24 systems analysed in depth (Sec. III-B). The stated window is January 2020 to February 2025, yet some 2026 sources appear.
- **Coding:** the taxonomies were refined over three cycles (Sec. III-C). No agreement figure is given.

**Governance content.**
- Six skill threat classes (Sec. VII-A).
- A four-tier trust model whose transitions are "enforced by the runtime, not by skill-provided metadata" (Sec. VII-B).
- Supply-chain controls (Sec. VII-D).
- Scanner layers: rule or AST, LLM semantic, reputation (Sec. VII-F). The paper describes these layers but does not code its corpus by them.

**Pooling.** None. Its utility numbers come from SkillsBench alone (Sec. VIII-D).

**Open problems (Sec. X).** Verified generation, admission verification, drift and liability.

**Not covered (checked).** Body searched for "unlearn", "forget", "retention", "expir", "delet", "revok" and "rollback": 0 hits. Conversational or profile memory, access control across principals and decision logs are absent.

## 3. 2609.00595, Yang et al., "SoK: When Safe Agents Fail Together: The Security of Multi Agent LLM Systems"

**Version read.** v1, 1 September 2026; full text.

**Scope and framework.**
- Systems with at least two separately addressable principals (Sec. 2.1).
- The A-I-R framework has four adversary positions, six interfaces, seven risks and eight attack paths, conditioned by eight configuration dimensions (Secs. 3, 4).
- Defences are compared by a five-part contract: path target, observation, intervention, trust boundary, recovery (Sec. 5.1).

**Corpus and method.** 197 works. The cut-off is described as a "frozen review cutoff" with no date given; the latest cited ids are 2606.x. It searched "major venues and scholarly indexes" plus snowballing, with no strings, screening counts or agreement figure (Sec. 2.2).

**Memory.**
- Memory appears as I3 state propagation, C5 state architecture and D4 state, provenance and information-flow governance.
- Its finding is that "containment is not recovery" (Sec. 5.3).
- Defences are coded by observation scope and intervention timing, not by who decides.

**Pooling.** It states that attack success rates "cannot be directly compared, ranked, or aggregated" (Sec. 6.2.2).

**Evaluation audit of 44 works (Sec. 6, Table 4).**
- 6 of 21 relevant works use a single-principal baseline.
- 42 assume fixed membership.

**Not covered (checked).** 0 hits for "unlearn", "forget", "retention", "expir", "delet" and "skill". Poisoning is mentioned only in passing.

## 4. 2612.06948, Samuel et al., "SoK: Security Benchmarking for Autonomous AI Agents"

The id and title are confirmed on arXiv.

**Version read.** v1, 4 December 2026; full text.

**Scope.** Security benchmarks for agents.
- The intended window is peer-reviewed work from 1 January 2022 to 31 August 2026 (App. A).
- It nonetheless lists arXiv entries and cites the GroupMemBench preprint.

**Framework.** Three pillars: offensive security, defensive security, and the security of agentic AI (Secs. IV, V). Benchmarks are compared on realism, scope and outcome verification (Sec. VIII), plus cost, release and contamination (Tables III, VI, VII).

**Corpus.** No total is stated. By count, Table III has 37 rows and Tables VI and VII have 35.

**Method (App. A).**
- **Search:** four databases and a Boolean query, plus snowballing.
- **Criteria:** IC1 to IC5 and EC1 to EC2.
- **Gaps:** no screening counts and no agreement figure.

**Memory.**
- ASB, AgentPoison, DSRM, SpAIware, GroupMemBench and COMMA are named (Sec. V).
- Principle P7 asks benchmarks to include cross-session memory.
- Sec. XI-C asks for harnesses covering sleeper payloads, gradual corruption of skill libraries, spread across sessions and unlearning after compromise.

**Evaluation principles.** P2 asks benchmarks to report benign utility, false refusal, cost and variance; P3 to calibrate judges against humans; P4 to include a baseline without ambient permissions.

**Its own experiment.** It runs one model on three benchmarks (Sec. VI) and pools nothing.

**Not covered (checked).** 0 hits for "forget", "erasure", "retention", "expir", "rollback", "stale", "access control", "multi-user", LongMemEval, LoCoMo and MINJA.

## 5. 2610.00093, Chen et al., "Safety in Self-Evolving Agents: A Survey"

The id and title are confirmed on arXiv.

**Version read.** v1. The abs page says it was submitted on 8 September 2026; the PDF title page says 2 October 2026. The HTML stops at Sec. 3.9, so Secs. 4 to 10, Tables 1 to 13 and Appendices A to E were read from the PDF.

**Scope.** Agents that update reusable state: memory, retrieval stores, tools, skills, workflows and model state (Sec. 1).

**Framework.** SAVER: Substrate × Adaptation → Violation → Exposure → Response. Adaptation has seven operations: add, abstract, activate, modify, forget, propagate, migrate (Sec. 4, Table 2).

**Corpus.** 683 papers frozen on 4 September 2026: 579 unique records from a 14 June 2026 search, 48 paper-card studies and 56 later works (App. A).

**Method (App. A, Tables 10 and 11).**
- Venue bands and query families.
- Snowballing to saturation.
- Screening into central, adjacent or background roles, with four evidence tiers.
- No dual coding and no agreement figure.

**Memory and skills.**
- Poisoning and laundered authority (Secs. 5.1, 5.2).
- Consolidation (Sec. 4.2).
- Forgetting and leftover copies (Secs. 4.5, 5.4).
- Admission and promotion gates (Sec. 7.1).
- Activation authority (Sec. 7.2).
- Rollback, deletion checks and contestability (Sec. 7.4).

**Coding and pooling.**
- Controls are coded by lifecycle stage and focus (Table 5), not by decider or evidence.
- It declines to pool or rank effects (Sec. 8.3, App. E).

**Evaluation.**
- None of 12 benchmark families gets a direct mark for Rollback, Delete or Contest (Table 6).
- It proposes three metrics (Sec. 8.1) and an eight-step evaluation loop (Table 7).

**Position against 2604.16548.** It cites that survey as a memory-security survey (Tables 1, 3). It makes no direct comparison and does not use VMG.

**Not covered (checked).** 0 hits for GDPR, right to be forgotten, tenant, role-based access, policy language, hash chain, append-only and supersession.

## 6. Skims of the two general memory surveys already in the corpus

**2603.07670, Du, "Memory for Autonomous LLM Agents"** (v1, 8 March 2026; full text).
- **Framework:** memory is a write, manage, read loop. Designs are sorted by how long memory lasts, how it is stored, and who controls it (rules, the prompted model, or a learned policy).
- **Method:** none stated. There are 63 references.
- **Governance mentions:**
  - Governance is one of five objectives: "support deletion requests, and comply with organizational policy" (Sec. 2.3).
  - Proposed metrics are "privacy leakage rate, deletion compliance, access-scope violations" (Sec. 5.4).
  - Access control lists for shared memory are "a natural but unexplored solution" (Sec. 6.5).
  - Sec. 7.5 covers per-user scoping, retention and "auditable deletion".
  - Sec. 7.7 asks for logging of every operation.
- **Not covered:** no threat model; "attack" and "provenance" never appear.

**2505.00675, Du et al., "Rethinking Memory in LLM based Agents"** (v3, 24 December 2025; partial).
- **Method:** a GPT-4o-mini relevance filter over more than 30,000 papers kept 3,923; Appendix B says 3,932.
- **Governance mentions:**
  - Forgetting is presented as targeted removal "to expunge sensitive, harmful, or private content" (Sec. 3.1.2), with unlearning in weights (Sec. 3.3.2).
  - Poisoning gets one sentence (Sec. 2.4.2).
  - Provenance tracking for conflicts is an open problem (Sec. 6.1).
- **Not covered:** "access control", "permission", "audit", "GDPR", "consent" and "stale" never appear.

## 7. Further surveys and SoKs found by search

### Governance and privacy surveys

**2606.30306, Ding et al., "Always-On Agents: A Survey of Persistent Memory, State, and Governance in LLM Agents"** (v1, 29 June 2026; full text).
- **Coding status:** it is coded in `defences.json`, so it is not duplicated in `surveys.json`.
- **Scope and framework:** persistent state beyond memory, including ledgers, permissions, credentials, provenance, triggers and side effects. It has six axes (authority, scope, mutability, provenance, recoverability, actionability), a ten-stage lifecycle and five invariants (Secs. 2, 4).
- **Corpus:** N=435, window January 2023 to June 2026 (A.1, A.3).
- **Method:**
  - Sources are named, with seed and citation chasing and example query strings (A.2).
  - Criteria I1 to I5 and E1 to E4 (A.3).
  - A blind second coding of 236 works: per-cell agreement 0.82 on stages (Cohen's κ=0.58) and 0.74 on axes (κ=0.44) (A.5).
- **Corpus findings:** authority appears in 72 of 435 works, and only 27 of 435 expose any rollback.
- **Pooling:** none.
- **Not covered (checked):** no decider or evidence coding ("who decides" and "classifier": 0 hits) and no instruction against enforcement comparison.
- **Position against 2604.16548:** it cites it as the neighbour "closest to our governance and failure-mode parts" and says its own survey is "broader in mechanism, evaluation, substrate, and domain coverage".

**2606.26627, "Agents That Know Too Much: A Data-Centric Survey of Privacy in LLM Agents"** (v1, 25 June 2026; full text).
- **Framework:** six data surfaces including memory (Table 2), six disclosure outcomes and four attack vectors (Tables 3, 4), and nine governance mechanisms rated by maturity (Table 5).
- **Corpus and method:** no count; a one-paragraph scope rule, with no search strings or screening.
- **Who decides:** argued in prose ("off the model and onto infrastructure", Secs. 5, 8) but not used as a coding axis.
- **Pooling:** none.
- **Not covered (checked):** retention or validity in time, tamper-evidence and consolidation. It does not cite 2604.16548.

**2611.26983, Lin, Wang, Zhang, "Privacy Protection in Self-Evolving Personal Agents: Persistent Memory and Cross-Carrier Transfer"** (v1, 20 November 2026; main body full).
- **Scope:** single-user memory privacy.
- **Corpus:** 180 sources with a 10 November 2026 cut-off.
- **Method:**
  - A 15-stage search over IEEE Xplore, Crossref, the arXiv API, ACL and Bing, with Boolean query families.
  - Six inclusion criteria and exclusions E1 to E9 (Secs. 2.1 to 2.3, S1).
  - Agreement only on 12 calls recoded by an AI reviewer.
- **Coding:** controls are coded by guarantee type and evidence distance, not by decider.
- **Its own diagnostics (Sec. 7.7):** deleting only the source in A-MEM left 16/24 items retained, against 0/24 with closure deletion.
- **Not covered:** it excludes poisoning by scope.
- **Position against 2604.16548:** it cites it as complementary.

**2606.04990, "From Agent Traces to Trust: A Survey of Evidence Tracing and Execution Provenance in LLM Agents"** (v6, 15 October 2026; partial, as the HTML ends in Appendix B.2).
- **Corpus:** 71 works.
- **Method:** snowballing from 15 seeds, with criteria stated. It has no second coder and says so (Sec. 1.1).
- **Systematises:** 11 memory systems on write, retrieval, conflict, staleness and verification (Table 6).
- **Coding:** provenance origin is coded (instrumented, inferred, declared, derived), but controls are not coded by decider.
- **Not covered (checked):** erasure, deletion, forgetting, unlearning and skills. It does not cite 2604.16548.

**2609.33013, "The Epistemics of Agent Memory"** (v1, 26 September 2026).
- **Type:** a research-programme paper, not a survey.
- **Content:** a governed consolidation gate, a ledger and rollback over a synthetic benchmark (Table 3).
- **Position against 2604.16548:** it cites it and claims to instantiate three VMG primitives.

### Agent-security surveys and SoKs with memory content

**2604.23338, Chu, "A Systematic Survey of Security Threats and Defenses in LLM-Based AI Agents: A Layered Attack Surface Framework"** (v2, 6 May 2026).
- **Corpus and method:** 116 papers, January 2021 to April 2026, from 1,634 records screened PRISMA-style by a single coder (Sec. 2.1).
- **Memory:** a memory layer (Sec. 3.3) and a cross-session temporality class.
- **Coding:** defences are grouped by 15 mechanism types, not by decider.
- **Pooling:** none.
- **Benchmarks:** none of the 10 benchmarks it surveys covers cross-session threats (Sec. 5.3.1).
- **Not covered (checked):** forgetting, deletion and retention.

**2611.10843, "Agents of Chaos: A SoK on Malicious Attacks on Agentic AI Systems"** (v1, 7 November 2026).
- **Corpus:** 98 of 186 sources coded to a July 2026 cut-off.
- **Coding:** two coders and a resolver (κ=0.75 on attack class).
- **Findings:**
  - Memory and RAG poisoning account for 34 of 284 atomic attacks, 31 of which activate on recall (Table IV).
  - Corrective safeguards number 14 of 452 and recovery safeguards 2 of 452.
- **Coding of safeguards:** by control type, not by decider.

**2503.09648, "A Survey on Trustworthy LLM Agents: Threats and Countermeasures"** (v1, 12 March 2025).
- **Memory:** one of six modules (Sec. 2.2), and it notes that no systematic memory evaluation exists (Sec. 2.2.3).
- **Method:** none stated.

**2612.06023, "SoK: Mapping LLM Agent Guardrails Against Real-World Incidents"** (v1, 3 December 2026).
- **Corpus:** 29 runtime mechanisms (15 judges, 14 deterministic enforcers) and 28 incidents.
- **Coding:** guardrails are coded by what they inspect. Coding was done by model releases with κ=0.57 and no human sessions.
- **Memory:** appears once in the body.

**2603.21654, "Towards Secure Retrieval-Augmented Generation"** (v1, 23 March 2026).
- **Scope:** a RAG security review "based on 152 papers".
- **Method:** none stated.
- **Memory:** agent memory appears only in Sec. 6.2.2.

### Skill surveys

**2602.12430, "Agent Skills for Large Language Models: Architecture, Acquisition, Security, and the Path Forward"** (v4, 2 June 2026).
- **Content:** synthesises skill-security studies and proposes four admission gates and four trust tiers (Sec. 6.4).
- **Who decides:** the gates mix static analysis, an LLM intent check, a sandbox and a permission manifest, so code and model deciders are distinguished within the proposal.
- **Status:** not built or evaluated.

**2608.29596, "A Systematic Survey of Agentic Skills: Architecture, Lifecycle, and Security"** (v2, 28 September 2026).
- **Coding:** admission gates are grouped by verifier: tests or sandbox, LLM judge, formal proof, human (Sec. 3.1.4).
- **Method:** none stated.
- **Not covered (checked):** deletion, retention, rollback, revocation and audit logs.

**2607.10113, "Dynamic Agent Skills: A Lifecycle Survey and Taxonomy of Evolving Skill Libraries"** (v1, 11 July 2026, TMLR).
- **Corpus:** 124 papers to 31 May 2026.
- **Coding:** verifiers are coded by form (execution, LLM judge, symbolic and others) and by admission policy (Table 4). This is the closest any surveyed work comes to coding by decider and evidence, and it is limited to skills.
- **Pooling:** explicitly declined (Sec. 13).

**2605.07358, "A Comprehensive Survey on Agent Skills"** (v3, 26 May 2026).
- **Scope:** security is marginal.
- **Method:** none stated.

### Unlearning

**2609.30909, "Machine Unlearning for Large Language Models: Foundations, Advances, and Agentic Extensions"** (v1, 25 September 2026).
- **Scope and method:** a narrative review to 25 August 2026, with 236 references.
- **Content:** "split forgetting" across stores and derived state, and required checks per storage location (Table 6).
- **Pooling:** refuses to pool and uses test-coverage codes instead (Table 10).
- **Not covered (checked):** poisoning and access control.

### General memory surveys

**2512.13564, "Memory in the Age of AI Agents"** (v2, 13 January 2026).
- **Framework:** forms, functions and dynamics.
- **Method and count:** none stated.
- **Governance:** Sec. 7.7 "Trustworthy Memory" asks for permissioned memory, user-governed retention, redaction and version-controlled, auditable memory.
- **Not covered (checked):** "secur", "poison", "unlearn" and "stale" found nothing.

**2602.06052, "A Survey of Agent Memory in the Second Half"** (v4, 4 August 2026, TMLR).
- **Corpus:** 218 papers, 2023 Q1 to 2025 Q4.
- **Governance:**
  - privacy-preserving memory (Sec. 3.3.1);
  - permission-limited memory views (Sec. 4.2.1);
  - governance directions (Secs. 9.2, 9.4).

**2610.35089, "Learning to Remember"** (v1, 26 October 2026).
- **Method:** a keyword and citation search is described, but no count is given.
- **Governance:** governance metrics (Table 9) and one paragraph on deletion logs and scopes (Sec. 8.5).

**2512.23343, "AI Meets Brain"** (v1, 29 December 2025).
- **Content:** Sec. 8 covers extraction and poisoning attacks and the defences against them, about 15 works.
- **Not covered (checked):** "access control", "unlearn" and "audit" found nothing.

**Surveys with no substantive governance content.**
- 2605.06716, "From Storage to Experience" (ACL Findings 2026), touches only temporal validity (Sec. 3.2).
- 2602.19320, "Anatomy of Agentic Memory".
- 2504.15965, "From Human Memory to AI Memory".
- 2601.09113, "The AI Hippocampus", has only weight unlearning.
- 2612.03187, "Federated LLM Personalization" (2 December 2026), covers memory and skills as utility, with three of nine methods reporting empirical privacy audits.

## 8. Across the surveys

| Question | Finding |
|---|---|
| Codes memory controls by who decides (code, model, instruction to the acting model) or by what evidence the decision reads, across memory kinds | None. Partial: 2607.10113 and 2608.29596 code skill-admission verifiers by form; 2612.06023 codes guardrails by what they inspect and records judge against enforcer. |
| Compares a policy given to the model as instruction with the same policy enforced | None of the surveys searched for it (2604.16548, 2606.30306, 2606.26627, 2611.26983, 2606.04990, 2609.33013). Among primary papers it is now measured, for example in 2611.36401, 2612.07857 and 2612.06827 (`surveys.json`). |
| Pools measured effects across papers | None. 2604.16548, 2609.00595 and 2610.00093 state that they will not. |
| Audits the evaluation practice of primary memory papers (baselines, seeds, judges) | 2609.00595 for multi-agent works; 2606.30306 and 2610.00093 for benchmark coverage. None does so for memory-governance papers. |
| States a reproducible search and screening method | Partly: 2606.30306 (with agreement), 2611.26983, 2611.10843 (with agreement), 2604.23338, 2602.20867, 2610.00093 and 2612.06948. 2604.16548 states that its strings and screening decisions were not archived. |
