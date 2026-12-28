---
date: 2026-12-28
author: claude-orchestrator
type: failure
card: GV69
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/offboard.ts
  - packages/core/test/bench/consent-counts.test.ts
  - packages/core/test/unit/doubles-delete-if.test.ts
supersedes: none
---

**What.** The whole core suite failed two tests that no single file of the card runs: an offboarding asked three statements more than its pinned count, and two test stores changed `delete` without `deleteIf`.

**Why.** The card looked up the earlier offboardings even where none could be completed. Its test stores left adoption's conditional delete on the inner store, so a fault set on a delete would not have reached it.

**Result.** The lookup runs only when another begin mark is open. An offboarding with nothing before it asks two statements more: the erase events of the person scope and the scope's marks. Both stores change the two deletes alike.

**Consequence.** The count is pinned at 73 with its reason. All gates were run again on the final code.
