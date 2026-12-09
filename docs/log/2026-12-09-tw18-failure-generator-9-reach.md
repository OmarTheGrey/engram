---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW18
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/delegation.test.ts
supersedes: none
---

**What.** Generator 9's first runs sent almost no stale plan (`staleSent` 0 to 3): few answers were held at all, since an answer is held only under a mark, and plans were recorded only for the subject of the step's own act.

**Why.** Marks came late or not at all in a run, and a later version of an answer left no older plan on record unless the next act named that answer.

**Result.** Each run now starts with Dana's own mark on Sam's answers, every held answer's release and decline plans are recorded after each step, edits and stale releases or declines are weighted up, and a stale act aims at a pending answer that moved on.

**Consequence.** The floors in the decision entry on the stale floor hold.
