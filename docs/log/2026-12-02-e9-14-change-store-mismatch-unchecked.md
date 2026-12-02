---
date: 2026-12-02
author: claude-agent
type: change
card: E9.14
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
  - packages/core/test/unit/receipt.test.ts
  - packages/cli/test/erase.test.ts
supersedes: docs/log/2026-12-02-e9-14-change-store-binding.md
---

**What.** Verification finding E914V-2 fixed: a store of another identity answers unchecked, not invalid, with a message naming both possibilities and asking for the store's root as it was when erased from.

**Why.** A store moved to another path verified invalid though the receipt was true.

**Result.** The store is not reread when its identity differs, so a backup elsewhere holding an erased record is no evidence either way (tested). CLI: an empty folder and a copy elsewhere now exit 3. The proof of concept's case moved from the tamperings to the unprovable cases.

**Consequence.** Invalid stays for evidence against the receipt.
