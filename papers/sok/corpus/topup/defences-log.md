# Top-up search log: defences, access control and governed memory systems

Date of search: 2026-12-08.

Scope: defences against memory poisoning (sanitisation, consensus, lineage and provenance, trust scoring, detection, repair and rollback); access control for agent memory (multi-user and multi-agent sharing with permissions, role or attribute based access, tenant isolation, capability and information-flow approaches applied to persistent state); memory systems or middleware that ship governance features; zero-trust or runtime-governance frameworks where persistent memory is a governed object; formal models of memory integrity or authority. Window 2023 to 2026-12-08.

## Queries

All queries ran through the web search tool. Mode is given in brackets.

1. defense against memory poisoning LLM agents arXiv (extended)
2. access control for LLM agent memory multi-user permissions arXiv (extended)
3. provenance tracking trust scoring agent memory rollback poisoning defense 2026 (extended)
4. multi-agent shared memory access control collaborative memory permissions LLM (extended)
5. zero-trust runtime governance framework LLM agents persistent memory state (extended)
6. information flow control taint tracking agent memory persistent state arXiv 2026 (extended)
7. memory sanitization consensus defense RAG agent memory poisoning detection (extended)
8. formal verification memory integrity LLM agent authority proof (extended)
9. memory middleware governance audit log policy engine agent memory scopes arXiv (extended)
10. tenant isolation vector database RAG access control LLM agent memory leakage defense (extended)
11. agent memory poisoning defense November 2026 arXiv (extended)
12. memory repair rollback forensic recovery poisoned agent memory (extended)
13. role-based attribute-based access control retrieval agent memory enforcement LLM (extended)
14. cryptographic signed memory entries agent memory integrity tamper-evident (extended)
15. "agent memory" defense write-time admission gate trust-aware retrieval December 2026 (extended)
16. secure multi-agent memory poisoning propagation defense shared memory isolation (extended)
17. governed agent memory provenance policy enforcement arXiv October 2026 (extended)
18. capability-based security persistent agent state LLM memory least privilege (extended)
19. certified robustness retrieval poisoning defense RAG knowledge base 2024 2025 (standard)
20. trusted execution environment encrypted memory LLM agent confidentiality memory store (standard)
21. AgentSafe hierarchical data management multi-agent memory security levels arXiv (standard; reference follow-up from query 13 results)
22. "Before It Persists" write-time defense multimodal agent memory SAGE-Mem arXiv (standard; reference follow-up from query 15 results)

Total: 22 searches (18 extended, 4 standard).

## Screening flow

- Candidates surfaced by search and not already in the 128-paper corpus: about 45 (search results also returned corpus papers such as A-MemGuard, GateMem, Governed Shared Memory, origin-bound authority, FARMA, MemPoison, SAFE-Mem and the long-term memory security survey; these were skipped).
- Candidates opened on a primary page: 33 (32 arXiv abstract pages, each checked for exact title, authors and first-version date; one ICML 2026 virtual-conference page, with its OpenReview page attempted).
- Full text (arXiv HTML) read for the 21 included papers; abstracts only for the excluded ones.
- Included: 21 (20 core, 1 context).
- Opened and excluded or deferred: 12 (table below).

## Included

| id | title (short) | relevance |
|---|---|---|
| 2505.18279 | Collaborative Memory: multi-user memory sharing with dynamic access control | core |
| 2606.12703 | SMSR: certified defence against runtime memory poisoning | core |
| 2610.28987 | PerMIT: machine-checked integrity theorems and community trust | core |
| 2605.14421 | MemLineage: lineage-guided enforcement | core |
| 2608.00426 | MAPLE-Guard: memory-link enforcement in multi-agent systems | core |
| 2608.10502 | Dependency-guided rollback repair | core |
| 2609.36373 | Audience-bound persistent memory | core |
| 2609.25563 | AkasicMEM: governed enterprise memory | core |
| 2601.07004 | MemTrust: zero-trust architecture for AI memory | core |
| 2603.11768 | SSGM governance framework | core |
| 2609.12320 | AIM: privacy-aware interoperable memory | core |
| 2608.21230 | Utility under attack: limits of content screening and provenance ranking | core |
| 2604.23374 | Ghost in the Agent (NeuroTaint) | context |
| 2601.05504 | Memory poisoning attack and defence on EHR agents | core |
| 2611.23346 | State-transfer auditing in the agent harness | core |
| 2607.22962 | ConsistencyGate: self-consistency admission control | core |
| 2610.13267 | DREAM: neuro-inspired memory repair | core |
| 2608.02843 | MutMem: cryptographically authorised mutation | core |
| 2605.03482 | MEMSAD: gradient-coupled anomaly detection | core |
| 2606.30306 | Always-On Agents survey | core |
| 2503.04392 | AgentSafe: hierarchical data management for multi-agent systems | core |

## Opened and excluded or deferred

| id or source | title | reason |
|---|---|---|
| 2405.15556 | Certifiably Robust RAG against Retrieval Corruption | Static-corpus RAG defence, not agent memory; context at most and better placed in a RAG or prompt-injection top-up. |
| 2603.02240 | SuperLocalMemory: Privacy-Preserving Multi-Agent Memory with Bayesian Trust Defense Against Memory Poisoning | In scope but deferred: single-author 11-page system note whose poisoning evaluation is a trust-separation statistic; lower priority than the 21 included. |
| 2606.22030 | When Does Belief-Based Agent Memory Help? Reliability-Conditional Updating and Provenance-Capped Poisoning Defense | Main subject is belief-based memory utility; the provenance-capped defence is secondary; deferred. |
| 2606.30566 | Retrieval Observability Bounds on Provenance Detection for Agent Memory Poisoning | In scope (falsifies a trajectory detector) but deferred; heavily revised across three versions, with v3 withdrawing v2 claims. |
| 2606.01138 | memorywire: A Vendor-Neutral Wire Format for Agent Memory Operations | Wire-format and interoperability contribution; governance is an optional review channel; deferred. |
| 2607.24625 | APPA: Recoverable Information-Flow Control for Real-World LLM Agents | Information-flow control at tool gateways, not specific to persistent memory; adjacent context for a prompt-injection top-up. |
| 2611.14061 | Isolation Is Not Confidentiality: Security Boundaries of Geometric Access Control in RAG | Access control for RAG vector stores, not agent memory; adjacent context, deferred. |
| 2609.32091 | Memory as Middleware for Self-Improving AI Agents | Vision paper on memory middleware; governance only named as a challenge; deferred. |
| 2605.11032 | Portable Agent Memory: A Protocol for Cryptographically-Verified Memory Transfer Across Heterogeneous AI Agents | Protocol and SDK with unit tests only, no security evaluation. |
| 2611.33385 | Poisoning Self-Evolving Security Policies in LLM Agents | Attack on a learned defence-policy memory; belongs to the attacks top-up, not defences. |
| 2609.32511 | Learning from Others, Acting for You: Cross-User Memory Sharing for LLM Agents | Cross-user sharing for utility; no access-control or governance contribution. |
| ICML 2026 workshop poster 67447 | Before It Persists: Write-Time Defense for Multimodal Agent Memory (SAGE-Mem) | Relevant write-time defence, but no arXiv version found and the OpenReview page was blocked by a browser verification wall, so the full text could not be read; recommend manual follow-up. |

## Not opened

Seen in search results but not opened on a primary page, so not screened: "Memory Poisoning Propagation and Repair Mechanism in Multi-Agent Collaborative Environments" (ACM DOI 10.1145/3806262.3806294), "Authorization-First Retrieval: Enforcing Least Privilege in Multi-Agent RAG Systems" (ResearchGate only), "Oracle Agent Memory as an Enterprise Memory Substrate" (2607.13157), "AgentGuard: An Attribute-Based Access Control Framework for Tool-Use LLM-Based Agent" (2605.28071), "Capability Minimization as a Safety Primitive" (2606.13884), "Dynamic Capability Scoping for Enterprise AI Agents" (2607.22445), "RAGSentinel" (2608.23965), "PRA-RAG" (2607.00012), "AgenTEE" (2604.18231). The first two are the most likely to be in scope.

## Overlap with other top-ups

2601.05504 (memory poisoning attack and defence on EHR agents) also appears in `attacks.json`, written by the parallel attacks top-up. It is coded here as measurement plus defence; deduplicate when merging.

## Fetch notes

- arXiv abstract pages were fetched for all 32 arXiv candidates without failure.
- The arXiv HTML full text was read through a page reader that returns the first 100,000 characters per call; for papers longer than that, only the first part was read, recorded as `read_depth: "partial"` with the portion noted in `caveats`. MemLineage (2605.14421) was read in two parts to cover its utility and overhead sections.
- The OpenReview page for SAGE-Mem (forum 6lJ6J3dDOx) returned a browser verification screen.
