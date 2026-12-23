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

**What.** The final review's six non-blocking points. (1) A snapshot's identity is the epoch's seq alone (principal.ts:326 and :389-392, events.ts `writeReachEpoch`): a log cut back and regrown to that seq is served stale to a handle that never read it behind, shown on two SQLite handles under twin. (2) principal.ts's header and docs/architecture.md say "at its next read"; only a read that resolves its reach (a search read, a guard without candidates) or a reach-changing write does. (3) settle's untrusted-key branch has no test. (4) `onReachMove` keeps one listener per handle; a set would not lose one. (5) The review-fixes entry cites PR.md, never committed. (6) The cross-process residue on an idle handle, as already stated.

**Why.** Recorded at merge for a later card, not fixed in it.

**Result.** For (1), decided: a generation value in `reach_epoch`, rewritten by every epoch-moving append, rebuild and fill, matched for a hit and in `confirmUnderLock`; it closes the rebuild limit too. After migration 15 merges it takes a new migration.

**Consequence.** One later card takes (1) to (5).
