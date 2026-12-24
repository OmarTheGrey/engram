---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV6
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/plane/batched-commit.test.ts
  - packages/core/src/plane/batch.ts
supersedes: none
---

**What.** Two first attempts failed. The write-between test's text guard expected to see an item appended straight to the log; the store's search never holds such an item, so the guard could not show it, batched or not. And the redecision first ran every guard at once: which committed first hung on which store search returned first, so the answers differed from the serial ones (a candidates guard, with no search, overtook the others and moved their access time).

**Why.** A test artefact, and an order left to the event loop.

**Result.** The test now appends a new item and a retirement, and checks a candidates guard admits the new one and a text guard drops the retired one. The redecision runs one guard after another in order of the time each asked for, as a committed batch records.

**Consequence.** The order is stated in batch.ts and the decision entry.
