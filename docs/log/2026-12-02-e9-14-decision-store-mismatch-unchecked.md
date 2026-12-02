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
  - docs/decisions/0051-crypto-shredded-erasure.md
supersedes: docs/log/2026-12-02-e9-14-decision-store-identity.md
---

**What.** Decided under delegation, for E914V-2: another store identity is unchecked; invalid is kept for evidence against the receipt (an erased record or a live key in the bound store, a broken chain or signature, a false count).

**Why.** A different or moved store is not evidence the receipt is false, and no command can reissue a past receipt against a new root.

**Result.** The bound store is the one with the receipt's identity; a verifier who moved it gives its old root through a link (a junction or symlink resolves to the same real path, as the verification found) or answers unchecked.

**Consequence.** ADR 0051's amendment, the help and AGENTS.md say so.
