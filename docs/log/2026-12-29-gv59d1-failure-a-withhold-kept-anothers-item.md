---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/hits.ts
  - packages/core/test/property/guard-hits.test.ts
supersedes: none
---

**What.** Reading the withholds once a statement first let one person's withhold keep back another person's item.

**Why.** The new form asked whether the item is among those withheld, and not whether by its owner.

**Result.** The comparison with the guard before found it on its 139th random log: one item fewer in the count of what the asker reaches. It nearly went unseen. The test had timed out after 15 minutes instead of failing, since the library was shrinking a real failure, and on a busy PC that looked like slowness. The row is now sought by person and item together.

**Consequence.** A property test that times out is taken for a failure until it has been run again to stop at the first one.
