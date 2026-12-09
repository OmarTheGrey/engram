---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW17
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/twin-answer.ts
  - packages/core/test/unit/plane/twin-answer-review.test.ts
  - packages/pi-package/profiles/twin.yaml
supersedes: none
---

**What.** One answer per ask: a second answer to the same read id is refused, one deny event (`engram/twin/answer/answered`), unless it names the latest answer's record id in `supersedes`; the new record names what it replaces.

**Why.** The review's finding 9: one ask could be answered any number of times, and every answer joins the owner's record and the recency budget. The reviewer's suggestion, taken as given.

**Result.** Checked inside the write slot, so two handles cannot both answer. A record is episodic, so under twin.yaml it retires after 90 days and counts toward the person scope's recency budget of 5,000; its event keeps it in the owner's record. twin.yaml is not edited.

**Consequence.** Card TW30 decides whether answer records need a retention rule of their own.
