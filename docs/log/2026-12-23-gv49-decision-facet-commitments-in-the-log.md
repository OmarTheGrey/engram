---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV49
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/log/facet-commit.ts
  - packages/core/src/plane/offboard.ts
  - packages/core/src/audit/report.ts
  - packages/core/test/unit/audit/report.test.ts
  - packages/server/test/operations.test.ts
supersedes: docs/log/2026-12-23-gv49-decision-audit-counting-rule-3.md
---

**What.** The review's preferred fix, taken: `facet_held` is gone. Before it redacts, an offboarding of a person who ever set a facet withhold commits each erased copy's facet (or none) in the item's chained erase event, an HMAC under the log's first digest key, each copy named by its number among the item's copies, never its seq (a log position GV31's option removes). A rule 3 recount reads it for a redacted item; an item no commitment judges fails counts as unrecountable, never OK; judged items are counted in a note.

**Why.** The viewer holds its own report, so any list of what is kept from it leaks. The smaller alternative still left served reports unrecountable. No digest key, no commitment: a keyless hash would reveal the erased item's facet.

**Result.** Served and core statements match between a facet-withheld item and one never shared.

**Consequence.** Erase reasons of such persons grow by one clause.
