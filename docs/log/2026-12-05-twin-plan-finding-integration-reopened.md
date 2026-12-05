---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TWIN-PLAN
chapter: related-work
pillar: twin
hypothesis: none
evidence:
  - docs/research/twin/07-integration-reopened.md
  - docs/readings/litreview/repo-honcho-dreamer-and-deletion.md
  - docs/readings/litreview/repo-openclaw-memory-plugin.md
supersedes: none
---

**What.** With licences no object and the freeze lifted, twenty-four projects were re-read to see what the old licence rule had set aside.

**Why.** The lead's words of 2026-12-05; the first study's verdict was made under ADR 0037's list.

**Result.** What flipped: most "ideas only" verdicts became ports of small parts (Graphiti's temporal helpers, Doppelganger's check digits, GBrain's answer prompt, Honcho's extraction and induction rules, omi's capture pieces); OpenClaw and Hermes Agent became integrations, Engram as their memory; a LoRA trainer and screenpipe became bounded sidecars. What did not: no engine can be the store. Honcho's peers and single messages cannot be deleted and its deletion completes with no signal; memU bypasses the gate; Supermemory and LongMemory have no per-item delete; Khoj, OpenRecall, Zep and the LLM Twin course give nothing.

**Consequence.** ADR 0065 and wave 6 of the plan.
