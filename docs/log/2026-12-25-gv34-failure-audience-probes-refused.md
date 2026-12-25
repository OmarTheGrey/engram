---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV34
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/test/leakage.test.ts
  - packages/server/test/noninterference-kit.ts
  - packages/server/test/noninterference.test.ts
supersedes: none
---

**What.** No leak probe and no noninterference call ever got an answer for a resolved audience. The leak suite's workspace held no directory, so three of its four audience probes were refusals and the fourth named the asker alone; the kit's one audience named an actor with no key, for a purpose no policy lists.

**Why.** Each suite accepts a declared refusal, and no guard against vacuity asked whether an audience had resolved.

**Result.** The leak workspace resolves dana, sam, fred and the probe actors; a new test requires each such guard to answer 200 and record its audience. The kit's key file holds bob, kim and cat, six guards name them, and both modes require, on each of the six setups that resolve one, guards answered, returning something and narrowed. No leak and no undeclared difference was found.

**Consequence.** The leakage row moves (gv34-measurement-leakage-answered).
