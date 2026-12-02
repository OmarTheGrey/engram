---
date: 2026-12-01
author: claude-agent
type: decision
card: E9.14
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
  - packages/core/src/plane/offboard.ts
supersedes: none
---

**What.** The shredded versions are read from the report event's reason, which the chain covers, and the operator key id from the key table's tombstone.

**Why.** The key table is outside the chain; reading the state from it would let a restored row change what the receipt is recomputed to.

**Result.** A row restored as live fails at keys, a tombstone deleted or its operator key changed fails at record; the state is shredded, kept (items kept back) or earlier.

**Consequence.** If `offboard.ts` rewords its shred clause, the tests fail.
