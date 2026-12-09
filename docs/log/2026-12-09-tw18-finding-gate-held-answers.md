---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW18
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/answer-record.ts
  - packages/core/src/plane/twin-answer.ts
supersedes: none
---

**What.** Card TW17's `twinAnswerIn` counted any allowed write of an answer record as an answer given, a candidate the write gate held included, so the owner's record (card TW14) listed a held answer as told. It now counts only a record written active, and a release.

**Why.** A held answer is not given until released.

**Result.** No registered byte moves: no registered condition holds an answer. A gate-held answer opens a request of the same shape as a mark-held one. Under a policy with no approval block such a request is never released, declined or expired (no route); the answer stays held and not given, as card TW17 had it.

**Consequence.** Card TW30 decides the twin profile's route.
