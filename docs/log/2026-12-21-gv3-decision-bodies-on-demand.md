---
date: 2026-12-21
author: claude-orchestrator
type: decision
card: GV3
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/items.ts
  - packages/core/src/plane/read.ts
  - packages/core/src/events.ts
  - packages/core/src/policy/evaluate.ts
  - packages/core/test/bench/count.test.ts
supersedes: none
---

**What.** A read returns the columns of the items in its reader's scopes and reads a body only when it needs the item whole: a store hit (its hash), a candidate, an item a narrowing or held list asks about, an item reached only through a grant. A read event's read counts are one upsert. The relearning rule looks one content up instead of asking the retired map's size, which read the whole scope.

**Why.** The review's speed work. No SQL prefilter on status, ttl and validity: the filter's counts are in the read's reason, and judging them outside `evaluateRead` would copy policy logic.

**Result.** The suite's read returns ten bodies at 100 and at 2,000 items (every reached body before), in 23 statements (30); a model's write asks two statements for the lookup (one before).

**Consequence.** `count.test.ts` fails if either regresses.
