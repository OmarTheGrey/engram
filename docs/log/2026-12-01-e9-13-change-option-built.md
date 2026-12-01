---
date: 2026-12-01
author: claude-agent
type: change
card: E9.13
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/policy/options.ts
  - packages/core/src/policy/cedar.ts
  - packages/core/test/unit/policy/load-options.test.ts
supersedes: none
---

**What.** `erasure.mode` is built: its row in `NOT_BUILT_YET` is deleted (the table is now empty), the loader takes `redact` and `shred`, and the Cedar export takes both.

**Why.** The option card E2.14 added for this card.

**Result.** `packages/core/test/unit/policy/load-options.test.ts` rewritten for the empty table, with a describe for erasure.mode: all pass.

**Consequence.** No option is left unbuilt; the check stays for the next.
