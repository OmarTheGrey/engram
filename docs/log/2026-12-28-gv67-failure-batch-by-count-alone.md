---
date: 2026-12-28
author: claude-orchestrator
type: failure
card: GV67
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/text-index.ts
  - packages/core/test/unit/plane/text-index.test.ts
supersedes: none
---

**What.** The review broke this card's batched fill of the index on Postgres: a batch was 500 items whatever their size.

**Why.** Only short items had been tried. With 500 items of 6,500 distinct words the statement passed its 30 seconds, at 10,000 the array passed jsonb's largest size, at 16,000 the string passed JavaScript's. It failed at every open, so the log could never be opened. The item by item fill built all three.

**Result.** A batch closes at 500 items or 4 MB, counted before any string is built; a larger item goes alone; each batch is one exchange, since writes held together share one wait. Emptying a large index passed the 30 seconds too, and is now in parts. By hand the sizes built in 42, 74 and 151 seconds, on a machine in use.

**Consequence.** A fill is bounded by bytes and tried on wordy items.
