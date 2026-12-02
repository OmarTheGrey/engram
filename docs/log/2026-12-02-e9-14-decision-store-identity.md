---
date: 2026-12-02
author: claude-agent
type: decision
card: E9.14
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
  - packages/cli/src/erase.ts
supersedes: none
---

**What.** Settled, for E9.14-1: the store's identity is what the surface gives (the CLI: kind and canonical root), bound as an HMAC under the log's digest key, with the log's live records as a positive control; a store with none of them is unchecked.

**Why.** The Adapter contract offers no identity, and a contract change would touch every adapter; a path in the clear would identify the folder.

**Result.** Another identity fails; an unknown one, a missing root, or a store missing or lacking the live records is unchecked. A person's only folder erased whole, with nothing else in it, verifies unchecked: an empty folder cannot be told from it.

**Consequence.** If wrong, a store moved to another path verifies invalid; the receipt is then reissued against the new root.
