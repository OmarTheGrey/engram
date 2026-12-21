---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/test/noninterference-kit.ts
  - packages/server/test/noninterference.test.ts
supersedes: none
---

**What.** The third review found branches no pair reached: every pair was served in process from an in-memory log over the fake store, and many request fields were set by no call. An erasure's receipt, made only on a log keeping a digest key, leaked the whole log's chain head unseen.

**Why.** Requests were chosen by hand, the workspace once, and nothing failed on an unexercised selector.

**Result.** Pairs are served from nine setups, each with a witness and drawn at random besides. Two selector tests derive every request field from each route's schema and every setting a handler or the plane reads, and fail on one no pair reaches unless named with why. Seen failing first: 282 fields and 23 settings. The receipt entry is now exercised.

**Consequence.** A new field, route or setting fails the suite until a pair reaches it or a reason names it.
