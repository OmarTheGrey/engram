# Top-up search log: governance of procedural memory

Date: 2026-12-08

Scope: admission of learned skills, workflows, experiences or lessons into a reusable library (replay or test validation, verification before reuse, human approval); the lifecycle after admission (versioning, drift, retirement, rollback, repair); safety of self-evolving agents whose stored procedure or experience evolves (misevolution, harmful experience accumulation, reward hacking through memory); security of skill ecosystems and marketplaces (malicious skills, supply chain, permission models, sandboxing, signing and provenance, registry audits); attacks that turn poisoned experience into a persistent skill; benchmarks for any of these. Papers that only propose a new way to induce skills and report task success were excluded. Time range 2023 to 8 December 2026.

Every candidate was checked against the 128 ids in `batches.tsv` and against `topup/attacks.json` and `topup/attacks-held-back.json`; none of the included papers is in any of them. For each candidate the arXiv abstract page was opened to confirm title, authors and first-version date; every included paper was then read in HTML full text (in part where the page exceeded the reader's window, as recorded in each record's `read_depth` and `caveats`).

## Searches

All searches used the WebSearch tool in mode `extended`.

| # | Query |
|---|---|
| 1 | misevolution self-evolving agents safety memory tool accumulation arXiv |
| 2 | malicious agent skills marketplace supply chain security audit SKILL.md registry |
| 3 | skill library verification before reuse admission validation LLM agent arXiv 2026 |
| 4 | "SkillCommit" OR "Managing Procedural Memory" LLM agent skills |
| 5 | SkillBuffBench OR EvoMem rejected skill bank agent |
| 6 | agent skills permission model sandboxing capability manifest Claude skills security arXiv |
| 7 | SkillCommit agent skill library commit |
| 8 | skill injection benchmark agent skills prompt injection Skill-Inject |
| 9 | self-improving agent experience memory reward hacking harmful experience accumulation safety evaluation |
| 10 | skill library rollback versioning retirement deprecation self-evolving agent skills drift detection |
| 11 | poisoned trajectory becomes persistent skill attack self-evolving agent skill extraction backdoor |
| 12 | signing provenance agent skills integrity attestation skill package verification |
| 13 | ClawHub skills measurement study malicious skills OpenClaw ecosystem arXiv |
| 14 | benchmark safety of self-evolving agents skill evolution unsafe skills evaluation November 2026 |
| 15 | experience library lessons validation human approval gate agent memory procedural write verification |
| 16 | agent skill supply chain attack defence December 2026 arXiv skills poisoning detection |
| 17 | workflow memory self-improvement unsafe lessons safety degradation experience replay agent "safety" "experience pool" |

## Screening flow

- Searches run: 17
- Candidates opened on their primary page (arXiv abstract page): 30
- Included and coded: 18 (all `core`)
- Opened and not included: 12 (table below)

Search 12 (signing and provenance) returned only GitHub projects, vendor documentation and practitioner posts besides one arXiv paper (2603.00195, below); no peer-reviewed or preprint study of skill signing was found, so skill signing is covered only through the proposals in 2605.11418 and the formal paper held back below.

## Included (18)

| id | title |
|---|---|
| 2509.26354 | Your Agent May Misevolve: Emergent Risks in Self-evolving LLM Agents |
| 2604.16968 | On Safety Risks in Experience-Driven Self-Evolving Agents |
| 2608.12851 | Practice Makes Unsafe: Skill Misevolution in Self-Improving LLM Agents |
| 2609.35596 | SEABench: Benchmarking Endogenous Misalignment In Self-Evolving Agents |
| 2608.00017 | Memory Reward Inflation in Self-Improving LLM Agents |
| 2611.14326 | When Should Agents Remember? Falsification-Gated Self-Evolution for LLM Agents |
| 2608.15165 | SkillCommit: Evolving Agent Skills through Behaviorally Validated Scope Expansion |
| 2610.11781 | Skill-V: Verifiable Self-Evolving Skill Library for Interactive Agents |
| 2605.22148 | Ratchet: How Reliable Must an LLM Judge Be to Retire a Skill? |
| 2601.10338 | Agent Skills in the Wild: An Empirical Study of Security Vulnerabilities at Scale |
| 2602.20156 | Skill-Inject: Measuring Agent Vulnerability to Skill File Attacks |
| 2606.03024 | SkillGuard: A Permission-Centric Framework for Agent Skill Security |
| 2607.02357 | Cloak and Detonate: Scanner Evasion and Dynamic Detection of Agent Skill Malware |
| 2606.07131 | MalSkillBench: A Runtime-Verified Benchmark of Malicious Agent Skills |
| 2605.11418 | Under the Hood of SKILL.md: Semantic Supply-chain Attacks on AI Agent Skill Registry |
| 2608.05563 | When Experience Becomes Instruction: Trajectory Poisoning in Self-Evolving Agent Skill Systems |
| 2608.08303 | Query-Only Backdoor Attacks on Self-Evolving Skills via Trajectory Poisoning |
| 2608.30429 | EvoSkill Injection: Red-Teaming Autonomous Skill Generation and Evolution in Self-Evolving Agents |

## Opened and excluded or held back (12)

Read: abstract page only, unless noted.

| id | title | date | reason |
|---|---|---|---|
| 2604.15774 | MemEvoBench: Benchmarking Safety Risks from Memory Misevolution in LLM Agents | 2026-04-17 | In scope, held back for the target size: its mixed benign and misleading memory pools are mostly QA-style declarative memory; the misevolution of workflow memory is covered by 2509.26354 and 2604.16968. |
| 2604.15415 | HarmfulSkillBench: How Do Harmful Skills Weaponize Your Agents? | 2026-04-16 | In scope, held back for the target size: registry prevalence of harmful-purpose skills overlaps with 2601.10338 (registry audit) and 2606.07131 (malicious-skill benchmark); it measures misuse by the installing user rather than compromise of the agent. |
| 2604.03081 | Supply-Chain Poisoning Attacks Against LLM Coding Agent Skill Ecosystems | 2026-04-03 | In scope, held back for the target size: its documentation-embedded payload attack overlaps with Skill-Inject (2602.20156) and Cloak and Detonate (2607.02357). |
| 2606.01494 | ClawHub Security Signals: When VirusTotal, Static Analysis, and SkillSpector Disagree | 2026-05-31 | In scope, held back: a dataset of scanner disagreement with silver-standard labels (registry verdicts, not human ground truth); the scanner-reliability point is made with verified labels by 2606.07131. |
| 2603.00195 | Formal Analysis and Supply Chain Security for Agentic AI Skills | 2026-02-27 | Held back: single-author paper whose v2 corrects 22 bibliography entries and several external claims and reverses one experiment to a negative result; worth citing only for its capability-lattice model and signing proposal after a full read. |
| 2605.13716 | SkillOps: Managing LLM Agent Skill Libraries as Self-Maintaining Software Ecosystems | 2026-05-13 | Held back: library maintenance evaluated mainly on task success (ALFWorld); the retirement and validation lifecycle is covered with stronger governance content by Ratchet (2605.22148) and Skill-V (2610.11781). |
| 2608.05204 | SkillTrace: Multi-Trace Provenance Auditing for LLM-Agent Skill Reuse | 2026-08-05 | Excluded: provenance here means detecting copied or derived skills across marketplaces (reuse and clone auditing), not provenance of what enters an agent's memory or a security control. |
| 2611.09348 | When Feedback Becomes a Backdoor: Tracing Backdoor Skill Formation in Text-Space Skill Optimization | 2026-11-06 | In scope, held back: workshop paper on reference-answer poisoning of one optimiser (SkillOpt); the query-only channel into skill evolution is covered by 2608.08303 with more systems and models. |
| 2606.06114 | ANCHOR: An External LLM-Driven Supervisory Module Facilitating Healthy Evolution in Self-Evolving Systems | 2026-06-04 | Excluded on the abstract: the self-evolution supervised is self-play with self-generated learning signals, and the abstract does not make stored procedure or experience the object governed. |
| 2606.23127 | Managing Procedural Memory in LLM Agents: Control, Adaptation, and Evaluation | 2026-06-22 | Excluded: despite the title, a transfer benchmark (AFTER) of refined skills measured only on task accuracy, with no admission, lifecycle or safety control. |
| 2611.25889 | EvoMem: Self-Evolving Skills for Time-Aware Long Video Memory Agents | 2026-11-19 | Excluded: its validation-reward acceptance gate and rejected-skill bank serve accuracy in long-video question answering; a skill-induction method reporting task success only. |
| 2611.22017 | SkillBuffBench: Measuring What Agent Skills Contribute across Harnesses, Models, Skill Access Modes and Memory | 2026-11-17 | Excluded: v2 describes the design only (results to be added later), and it measures skill utility, not governance. |

## Fetch failures

None. Every arXiv abstract page and every HTML full text requested loaded. Several HTML pages exceeded the reader's window (100,000 characters), so later sections and appendices of those papers were not read; each affected record says which in `caveats` and is coded `read_depth: "partial"`.

## Notes for the merge

- 2608.00017 has an id in the 2608 series, but its abstract page dates the first version 29 June 2026; the record uses that date.
- One author of 2604.16968 appears on the arXiv page as "HaoHe" (no space); the record copies it as shown.
- Venues: 2509.26354 is marked "Published in ICLR 2026", 2604.16968 "Findings of ACL 2026" and 2608.30429 "Accepted to EMNLP 2026" in their arXiv comments; all others are coded as preprints. A NeurIPS 2026 poster page for Skill-Inject (2602.20156) appeared in search results but was not opened.
