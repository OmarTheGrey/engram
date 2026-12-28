---
date: 2026-12-28
author: claude-orchestrator
type: failure
card: GV69
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
  - packages/core/test/unit/plane/offboard-report.test.ts
supersedes: none
---

**What.** The review found a receipt that verified invalid as it was issued: a first run deletes a record, a backup brings it back, and the second run's sweep cannot delete it and says so.

**Why.** The second receipt names the first run, whose erase event says that the record was deleted. The verifier read the store, found it and took it as evidence against the receipt.

**Result.** Where the receipt's own sweep was refused on the record, or could not list the store, the record counts as left there: unchecked. The first repair looked at any later sweep and so hid a record that came back after a clean one; a test now holds that case invalid.

**Consequence.** Receipts that name an earlier run or an unswept scope are format 2. Every other receipt keeps its bytes.
