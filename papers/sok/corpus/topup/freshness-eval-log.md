# Top-up search log: freshness and consistency, evaluation methodology

Date: 2026-12-08

Topic: (1) freshness and consistency of agent memory (stale or superseded facts, conflicts, temporal validity, revocation, consolidation drift, fabricated memories, write-time against read-time resolution); (2) evaluation methodology bearing on governance claims (benchmark audits, judge reliability, controlled baselines, per-stage diagnostics, multi-agent memory benchmarks, benchmarks of a governance property).

Output: `freshness-eval.json` (21 papers: 18 core, 3 context).

## Searches (18)

| # | Query | Mode |
|---|---|---|
| 1 | LLM agent memory knowledge update conflict stale facts benchmark arXiv 2026 | extended |
| 2 | bi-temporal memory LLM agents temporal validity superseded facts arXiv | extended |
| 3 | audit of long-term memory benchmarks label errors LLM judge reliability LoCoMo LongMemEval | extended |
| 4 | memory consolidation summarisation drift corrupts facts LLM agent memory arXiv | extended |
| 5 | no-memory baseline long-context baseline agent memory evaluation confound study arXiv | extended |
| 6 | multi-agent shared memory benchmark consistency conflicting writes LLM agents | extended |
| 7 | hallucinated fabricated memories LLM agents false memory memory systems evaluation | extended |
| 8 | contradiction detection resolution agent memory store write-time read-time conflict resolution | extended |
| 9 | knowledge update benchmark personal assistant memory changing user preferences over time temporal reasoning arXiv 2025 | standard |
| 10 | benchmark agent memory deletion provenance access control governance property evaluation 2026 arXiv | extended |
| 11 | memory expiry revocation time-to-live LLM agent memory invalidation arXiv | extended |
| 12 | "memory" agents arXiv November 2026 stale outdated memory | extended |
| 13 | AuthMem-Bench OR PersistBench OR MemSyco-Bench OR MemOps benchmark agent memory arXiv | extended |
| 14 | LongMemEval-V2 benchmark | standard |
| 15 | RHELM memory benchmark LLM agents | standard |
| 16 | per-stage diagnosis memory system extraction update retrieval failure attribution benchmark agent memory | extended |
| 17 | PersistBench when should long-term memories be forgotten cross-domain leakage sycophancy | standard |
| 18 | agent memory benchmark December 2026 arXiv evaluation reliability reproducibility memory systems | extended |

Searches 13 to 17 followed names that corpus papers compare against (AuthMem-Bench, PersistBench, MemSyco-Bench, RHELM, LongMemEval-V2, MemOps).

## Screening flow

- Candidates surfaced by search and not already in the corpus: more than 50 distinct arXiv ids in result lists (not counted exactly).
- Opened on a primary page (arXiv abs page, plus HTML full text for every included paper): 31.
- Included: 21 (18 core, 3 context).
- Opened and not included: 10 (table below).
- Not found on a primary page: MemOps (appears only in a third-party benchmark registry; no paper located), so it was not opened or included.

Every included paper was opened on its arXiv abs page and its HTML full text was read through a summarising fetch; for long papers only the first 100,000 characters of the HTML were read, which each entry's `caveats` field records.

## Opened and excluded

| id | Title | Reason |
|---|---|---|
| 2603.11768 | Governing Evolving Memory in LLM Agents: Risks, Mechanisms, and the Stability and Safety Governed Memory (SSGM) Framework | In scope (semantic drift, freshness gates) but a conceptual framework with no implementation or experiments; deferred to the surveys and position sweep, recommend checking it is coded there |
| 2611.21019 | MemDoctor: Stage-wise Error Attribution and Repair for MLLM Agent Memory | Per-stage diagnosis of multimodal memory errors; no governance property, and its update stage does not treat stale or conflicting memories; context at most, cut for priority |
| 2606.09900 | Less Context, More Accuracy: A Bi-Temporal Memory Engine for LLM Agents Where a Lean Retrieved Context Beats the Full History | Bi-temporal invalidation system with useful measurement-integrity notes, but a single-run, single-benchmark system paper whose governance controls are not evaluated as such; cut for priority. Its system name collides with the name of the project this corpus is built for, which would need care if it is added later |
| 2608.01619 | When Memory Updates but Behavior Does Not: Repairing Implicit Stale Dependencies in Personalized Agent Responses | In scope (stale dependencies, LLM-proposed and code-verified transitions on STALE), read at abstract level only; cut for priority, a candidate for a further top-up |
| 2605.17830 | Remembering More, Risking More: Longitudinal Safety Risks in Memory-Equipped LLM Agents | In scope for evaluation methodology (NullMemory counterfactual, human-validated judge) but its properties (confidentiality, authorisation) belong to the privacy and access-control sweeps; recommend checking it is coded there |
| 2605.31086 | Beyond Static Dialogues: Benchmarking Realistic, Heterogeneous, and Evolving Long-Term Memory (RHELM) | General long-term memory benchmark with evolving timelines; no governance property or evaluation-audit contribution |
| 2605.12493 | LongMemEval-V2: Evaluating Long-Term Agent Memory Toward Experienced Colleagues | General web-agent memory benchmark (dynamic state tracking among five abilities); no governance property |
| 2610.05124 | Memory Canonicalization: A Framework and Benchmark for Cross-Model Drift in Persistent LLM Memory | Cross-model semantic and emotional drift pilot (176 objects); exploratory, no effect survives correction, not about temporal validity |
| 2603.17781 | Facts as First Class Objects: Knowledge Objects for Persistent LLM Memory | Reports compaction loss of stored facts, but its main subject is a retrieval architecture against in-context memory with no governance control; cut for priority |
| 2609.39473 | Beyond the Shadows of Plato's Cave: Evaluating False Memory in Autonomous Agents via Counterfactual Reasoning | "False memory" here means biased internal beliefs detected from hidden states on reasoning benchmarks, not stored agent memory |

## Candidates seen in search results but not opened

Recorded so a later sweep can pick them up: 2608.20685 (temporal validity on GitHub fix histories), 2610.25123 (dependency-tethered memory), 2609.00243 (invalidation contracts), 2608.10502 (dependency-guided rollback repair), 2611.06545 (unsupported policy in self-written handoff summaries), 2610.05281 (incoherence in volatile agent context), 2608.08236 (LatticeMind), 2604.17283 (HorizonBench), 2604.20006 (Memora), 2611.17338 (memory filtering under resolver errors), 2607.22690 (LazyMem, includes a judge-label audit), 2608.17756 (D2ACCI), 2605.26302 (AgingBench), 2602.22769 (AMA-Bench), 2610.30485 (MemPABench), 2606.22030 (belief-based memory with provenance-capped poisoning defence), 2608.00009 (AgentMemBench), 2608.20664 (DreamBench-SWE), 2611.03743 (EvoMemState). A non-peer-reviewed audit of LoCoMo answer keys (Penfield Labs, Substack) was seen but has no primary scholarly page and was not used.

## Fetch notes

No fetch failed. The fetch tool would not reproduce abstracts verbatim, so titles, authors and dates were taken from the arXiv abs pages and content from summarised HTML reads. Long HTML pages were truncated at 100,000 characters; affected entries say which sections were not seen.
