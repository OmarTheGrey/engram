---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV4
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/principal.ts
  - packages/core/src/events.ts
  - packages/core/test/property/principal-snapshot.test.ts
  - docs/architecture.md
  - docs/log/2026-12-23-gv4-change-review-fixes.md
supersedes: none
---

**What.** The final review's non-blocking points. (1) A snapshot's identity is the epoch's seq alone (principal.ts:326, :389-392; `writeReachEpoch`): a log cut back and regrown to that seq is served stale to a handle that never read it behind (shown on SQLite). (2) "At its next read" in principal.ts's header and docs/architecture.md holds only for a read that resolves reach (a search read, a guard without candidates) or a reach-changing write. (3) settle's untrusted-key branch is untested. (4) `onReachMove` keeps one listener per handle. (5) The review-fixes entry cites PR.md, never committed. (6) The idle-handle residue, as stated.

**Why.** Recorded at merge.

**Result.** For (1), decided: a generation value in `reach_epoch`, rewritten by every epoch-moving append, rebuild and fill, matched for a hit and in `confirmUnderLock`; it also closes the rebuild limit. After migration 15 merges it needs a new migration.

**Consequence.** A later card takes (1) to (5).
