---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV24
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/plane/view-as.test.ts
  - packages/core/test/unit/plane/cross-handle.test.ts
  - packages/server/test/noninterference.test.ts
supersedes: none
---

**What.** The whole core run on this card's tree was stopped after about an hour, unfinished, on the lead's word to merge without further reruns. The Postgres report mode of the noninterference file, queued behind it, never started.

**Why.** The machine was at full load, shared by five suites.

**Result.** Until then 28 cases had failed in eleven core files. All but one ran past 30 seconds, and that one is the secrets file's timing of a rule. No error text was printed, since the run was cut, and none was rerun alone, so none is shown to be a time limit. The 23 core files that touch this card's modules had run apart: 22 passed, and the other passed once card GV34's fix was in.

**Consequence.** Whole core and report mode at the invariants' size stay unshown on this tree, for the next round.
