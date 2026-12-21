---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: GV3
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/workspace.ts
  - packages/core/src/crypto/digest-key.ts
  - packages/core/test/unit/plane/digest-refill.test.ts
supersedes: none
---

**What.** A log whose digest key is held wrapped migrated to 14 with every content digest null, and never refilled. The workspace opener migrates the log before it attaches the operator key, so the migration's fill could not open the key; keeping the key afterwards rewrote nothing, since it rewrites only when a log first gets a key. Every later write to such a scope that looked up retired content read and hashed every body of the scope.

**Why.** The fill ran once, at migration, on whatever the handle could open then; nothing ran when a handle could open more.

**Result.** Found by the review (finding 3), probed at 50 items: 50 nulls, still 50 after the operator key and the key were attached. Closed by the refill decision; the test reproduces the probe on both backends.

**Consequence.** None beyond the refill.
