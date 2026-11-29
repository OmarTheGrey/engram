---
date: 2026-11-29
author: claude-orchestrator
type: decision
card: PC1
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - docs/decisions/0054-systems-thesis-with-pilot-proofs-of-concept.md
  - docs/tasks/lead-decisions.md
  - docs/tasks/poc-plan.md
supersedes: none
---

**What.** ADR 0054 is accepted by the lead: a systems thesis with pilot-size proofs of concept, and the full benchmark programme is not run.

**Why.** The lead does not intend to run whole benchmarks and asked how far the project can go without live runs. Everything about the system is proved, measured model-free or shown on scripted models; only five claims about model behaviour need a real model.

**Result.** The lead's four answers of 2026-11-29: a small pilot for each of H1 to H5; H1 to H5 as research questions, not confirmatory tests; the quantised DeepSeek build, free OpenRouter endpoints and optionally Meta's Muse Spark; at most 250 dollars for every live run together. The first live run is H1's pilot on 15 December 2026.

**Consequence.** Cards PC1 to PC9 carry it out (`docs/tasks/poc-plan.md`); card X22 comes forward. Three questions stay open for the lead.
