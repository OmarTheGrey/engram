---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV51
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/principal.ts
  - packages/core/src/items.ts
  - packages/core/test/unit/plane/guard-work.test.ts
supersedes: none
---

**What.** A carry reads at most the larger of 500 events (`CARRY_EVENTS_MIN`) and the rows the snapshot held when last read whole, less the events already carried since; past that the reach is read whole and the count starts again. It is refused when the event at the shell's head is not the one it read (`head_id` joins the reach key), or when the epoch's event does not move the epoch. It is read between two reads of the key, as a build is, not on GV6's read snapshot.

**Why.** The budget keeps a carry no dearer than a build and amortises the hand-edit limit; the head check catches a log cut back below the shell and grown again, which the epoch's identity alone misses. The key check needs no second connection and runs on every Db wrapper.

**Result.** Both refusals and the budget are tested.

**Consequence.** The card's "on GV6's read-snapshot primitive" was not needed.
