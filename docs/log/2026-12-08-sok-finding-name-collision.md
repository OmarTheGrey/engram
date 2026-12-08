---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: none
chapter: related-work
pillar: research
hypothesis: none
evidence:
  - papers/sok/corpus/topup/freshness-eval-log.md
supersedes: none
---

**What.** An unrelated research system on arXiv carries the project's name.

**Why.** The search for the SoK paper opened it while screening work on temporal memory.

**Result.** arXiv 2606.09900, "Less Context, More Accuracy: A Bi-Temporal Memory Engine for LLM Agents Where a Lean Retrieved Context Beats the Full History", names its bi-temporal memory engine Engram (the row for 2606.09900 in `papers/sok/corpus/topup/freshness-eval-log.md`). It is a memory store with temporal invalidation, not a control plane, and it evaluates no governance control.

**Consequence.** The SoK does not name the plane, so it is unaffected. The product paper and the thesis must distinguish the two on first mention, and a search for the project's name will return that paper. Whether to keep the name for publication is the lead's choice.
