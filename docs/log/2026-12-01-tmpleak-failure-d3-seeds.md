---
date: 2026-12-01
author: claude-agent
type: failure
card: TMPLEAK
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/test/temp-leak.test.ts
  - packages/core/src/distill/validate.ts
supersedes: none
---

**What.** The D3 case of the temp-leak test first narrowed D3's fixture config to one candidate at seed 1, and failed for the wrong reason.

**Why.** Replay validation refuses evidence that does not cover the registered seeds: "replay validation: the replay ran seeds 1, not the registered seeds 1, 2, 3" (`scoreReplay`, validate.ts).

**Result.** The test keeps the registered seeds and narrows only the candidates; it then failed for the right reason (30 `engram-d3-*` folders left) and passes after the fix.

**Consequence.** None.
