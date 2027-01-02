---
date: 2027-01-02
author: claude-orchestrator
type: finding
card: PC21
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - packages/core/bench/guard.ts
  - packages/core/test/bench/guard-harness.test.ts
  - docs/tasks/GV67.md
supersedes: none
---

**What.** Card GV2's harness does not yet measure what proposal P9 now says it measures.

**Why.** P9's second edit was to say that the harness measures the guard on its new default search. The code was read first.

**Result.** The table's cells take the plane's own match by default; a test holds them to it. `--retrieval index` is recorded as an override, and the table then calls itself no result. Card GV67 left the change for the lead's answer. The workload file's `store` field also still describes the old fetch, and its hash is pinned.

**Consequence.** Card GV59g changes the harness's default this round. P9 says what the table measures, not what the harness still lacks: that would go past the two approved edits.
