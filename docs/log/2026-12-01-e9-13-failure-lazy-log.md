---
date: 2026-12-01
author: claude-agent
type: failure
card: E9.13
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/crypto/sealed.ts
  - packages/core/test/unit/crypto/seal-review.test.ts
supersedes: none
---

**What.** Eight tests of the CLI failed on this branch: commands that must not create a log (events, explain, export, policy, simulate, the TUI's review) made one.

**Why.** The workspace opener opens its log on the first read of the deps' `db`, and `createPlane` called `prepareSealing`, whose check for a handle that already seals (the verification's V-1) read `db` on every plane.

**Result.** `prepareSealing` no longer reads a lazily opened log when there is nothing to seal (no shred, no provider); `offboard` still reads it, so a redacting erasure of a sealed handle is refused there. Tested with deps whose `db` counts its reads; both mutants killed. The CLI's project passes (1196), with no log left behind.

**Consequence.** The CLI and server projects run on every pass of this card.
