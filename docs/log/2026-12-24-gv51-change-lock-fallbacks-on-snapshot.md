---
date: 2026-12-24
author: claude-orchestrator
type: change
card: GV51
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/items.ts
  - packages/core/src/plane/principal.ts
  - packages/core/test/unit/plane/snapshot-retry.test.ts
  - docs/log/2026-12-24-gv6-finding-lock-fallbacks.md
supersedes: none
---

**What.** GV6's finding on the lock's fallbacks, which named this card, closed. After its two optimistic tries, `resolvePrincipal`'s build and `IndexedReach`'s constructor read the reach through `consistently` (items.ts): on the handle's read snapshot where it has one, under the lock otherwise, and inside a transaction, where `Db.snapshot` refuses with `SnapshotUseError` and the transaction already reads one state.

**Why.** Under heavy writing a guard took the write lock to resolve its reach before its own decision. Every caller of the two is a read's prepare stage, outside any transaction; the refusal's fallback keeps any later caller correct, as GV6 feared a write's own reach read might not be.

**Result.** `snapshot-retry.test.ts` gains a case per path on both backends: one snapshot, no lock, the same items.

**Consequence.** A Postgres process under write contention may open the worker's second connection where it did not before.
