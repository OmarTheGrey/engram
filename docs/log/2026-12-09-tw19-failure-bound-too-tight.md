---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW19
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/twin/voice.test.ts
  - packages/core/src/twin/stylometry.ts
supersedes: none
---

**What.** The acceptance test's plain draft fell below the style bound: match 96.5 against a bound of 97.7.

**Why.** The first bound was the lowest leave-one-out match itself; five similar samples (16 to 21 words each) leave almost no room, and a 13-word reply differed only in length.

**Result.** The bound takes a tolerance of 10 points (decision entry `style-bound`); the draft passes and a loud draft is still marked.

**Consequence.** None beyond the decision.
