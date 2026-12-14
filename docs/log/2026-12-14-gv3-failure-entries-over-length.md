---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: GV3
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - scripts/check-log.ts
supersedes: none
---

**What.** `make lint-docs` failed twice on this card's own log entries: three bodies of 153 to 157 words, then one of 151, over the limit of 150.

**Why.** The entries were written before the gate was run, and the second trim was one word short.

**Result.** Each body trimmed; the gate rerun.

**Consequence.** Count words before the gate, not after.
