---
date: 2026-12-03
author: claude-agent
type: decision
card: RN2
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - docs/tasks/RN2.md
  - packages/runner/src/journal.ts
  - packages/runner/src/spend-cap.ts
supersedes: none
---

**What.** Card RN2's file is restated in the format of card X22 from the code on main at `de4349ff`.

**Why.** The card was written with ADR 0001 in October, before the runner learned to resume (RV1), shard (RV6) and stop at the spend cap (X22). Its single line of files and its acceptance did not say that the durable path must keep those checks, nor where checkpoints live.

**Result.** The card now names the existing journal checks the durable path must reuse, the pin it needs (`@earendil-works/pi-durable` 1.3.0 with its two new transitive packages), the acceptance as a vitest file on RN1's fixture config, and the decisions left to the implementer.

**Consequence.** The card is marked blocked until the pin is agreed (`docs/log/2026-12-03-rn2-finding-pi-durable-not-pinned.md`).
