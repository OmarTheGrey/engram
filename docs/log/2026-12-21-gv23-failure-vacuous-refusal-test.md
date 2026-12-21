---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: GV23
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/test/guard-stats.test.ts
supersedes: none
---

**What.** The test "a refused caller's answer is the same bytes ... however many guards others made" never asked the busy app: Eve guarded on an uncredentialed app, and Dana's refusal came from a third, fresh app with no guards at all.

**Why.** The busy app and the asked app were built apart, so others' activity could not reach the compared bytes.

**Result.** Rewritten: Eve, verified by her token, writes and guards five times on one credentialed app; its reader sees the five; Dana's refusal there equals her refusal on a quiet app. A plant appending the guard count to the refusal message failed it ("0 guards" against "5 guards"); the plant was removed. The old test would have passed the plant, both counts zero.

**Consequence.** A noninterference test compares answers from the server the activity happened on.
