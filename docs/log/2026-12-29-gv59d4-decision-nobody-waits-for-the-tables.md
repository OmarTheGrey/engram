---
date: 2026-12-29
author: claude-orchestrator
type: decision
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0080-a-page-of-the-log-is-read-by-its-lanes.md
  - packages/core/src/plane/timeline-fill.ts
  - packages/server/test/events-page.test.ts
supersedes: none
---

**What.** The migration makes empty tables. They are filled in small batches by whoever has the log open: a server behind its answers, a command for 200 ms, a hook not at all. Until they are filled whole, every answer is made from the events.

**Why.** The first design filled them at the open and took 114 to 160 s for a million events. The lead's agent refused that wait.

**Result.** Answers are equal before, after each batch, when a batch's process dies before its commit, with two processes filling, and with an erasure half way. No statement of an answer names the tables before they are ready.

**Consequence.** Pages of a long log stay slow for some minutes after an upgrade, and right.
