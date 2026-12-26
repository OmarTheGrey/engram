---
date: 2026-12-26
author: claude-orchestrator
type: decision
card: GV36
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/gateway.ts
  - packages/gateway/test/helpers.ts
supersedes: none
---

**What.** The gateway's plane always uses the text index, with no flag to turn it off.

**Why.** Its questions are sentences, which each store's own search matches in its own way, and only the index's fetch is one a deadline bounds.

**Result.** `engram gateway` opens the workspace with `retrieval: index`; the guard's deadline is 50 ms unless `--deadline-ms` names another.

**Consequence.** The gateway takes `engram serve`'s workspace flags except `--retrieval`, `--guard-batch` (a guard with a deadline takes the single path) and `--stats-reader` (it serves no statistics).
