---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV49
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/audit/report.ts
  - packages/server/test/noninterference-kit.ts
  - packages/server/test/noninterference.test.ts
supersedes: none
---

**What.** The independent review's blocking finding: the first build of counting rule 3 put `facet_held` into every viewer's statement, and POST /audit/export served it to the very viewer the facet withhold hides items from. Its length told the viewer how many items were kept back, and any id it knew could be tested against it, so a withheld item was no longer answered as one never shared (ADR 0069, GV31's option).

**Why.** The decision entry weighed a holder of the report alone, not the viewer as one. The noninterference kit had no facet withhold among its hidden acts, so it could not see the field differ.

**Result.** Seen failing first: a served two-world test, a core one, and the kit with a new `facet-withheld` witness (undeclared `statement.predicate.facet_held`). Each passes after the fix.

**Consequence.** The witness stays; the random draws are unchanged.
