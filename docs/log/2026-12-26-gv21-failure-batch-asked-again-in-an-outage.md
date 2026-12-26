---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/batch.ts
  - packages/core/test/unit/plane/batched-commit.test.ts
supersedes: none
---

**What.** Under `--guard-batch`, a connection lost while a batch recorded its guards was taken for one guard's own failure. Every guard of the batch, up to 32, was then decided again by itself, each able to wait the outage out in turn while the process answered nothing.

**Why.** The catch around each record turned every error into "decide the batch again", which card GV6 wrote for a guard whose own event does not parse.

**Result.** A log that cannot answer is the batch's loss: the first one is every remaining guard's answer, an empty context under `engram/guard/connection-lost`, in the commit, in the preparation and when guards are decided one by one. The test counts transactions: one, where there were five.

**Consequence.** The next batch connects again. One guard's own failure still sends the batch back.
