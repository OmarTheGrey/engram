---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV32b
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
  - packages/core/src/plane/offboard.ts
  - packages/core/test/unit/receipt.test.ts
supersedes: none
---

**What.** The noninterference property failed on the base branch's own code: an offboarding that erases a question the leaver had asked another person (card TW16) threw `the offboarding has no chained manifest naming its erase events` when its receipt was built. The person was already erased, so no receipt could be had.

**Why.** Such a question lies in the asked person's scope, so its erase event's `scope_from` is that scope. The receipt counted only erase events of the leaver's scope, so its list never matched the manifest's. The counterexample reproduces at 12bc04320.

**Result.** The receipt counts an erase event by scope or by the offboarding its reason names. A test failed first on SQLite and embedded Postgres; the receipt now issues, counts the question and verifies.

**Consequence.** Receipts issued before are unchanged: they had no such event.
