---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/retention.ts
  - packages/core/src/visible.ts
  - packages/core/test/unit/plane/retention-review.test.ts
supersedes: none
---

**What.** The fourth pass hid a withheld victim from the reason text only. In its own test, hr's write answer still named sam's withheld item by id. The timeline showed hr the eviction event with its id, a sweep listed withheld ids, and protect_trusted's refusal counted the withheld item, even under the option. The kept reason claiming the victim was "an item the writer may read either way" was false.

**Why.** I fixed the wording where the review pointed and checked no other surface carrying the id.

**Result.** In every mode, a withheld item is named by no eviction surface. The refusal names no count under the option or while a withheld item is in the scope. A withhold is judged at the log's access time.

**Consequence.** A withhold fix covers every surface that carries the id.
