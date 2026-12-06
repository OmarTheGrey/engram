---
date: 2026-12-06
author: claude-orchestrator
type: decision
card: TW11
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/XXXX-withhold-and-pause.md
  - packages/core/src/plane/read.ts
  - packages/core/test/unit/plane/withhold.test.ts
supersedes: none
---

**What.** A withheld item is out of every other reader's reach: not a candidate, not counted in `filtered`, its id answered by a by-id read as an id the log never held (ADR XXXX, decision 4, extending ADR 0047's decision 2).

**Why.** Card TW11 asked whether a withheld item counts in `filtered`. Counted, as a read with text counts an item behind a lapsed grant, it would tell a colleague that something it may once have read is now held back, against ADR 0063's decision 8.

**Result.** The acceptance test compares Sam's reads (with text, without, by id) with a world in which the item was never granted: equal once the read event's own id and seq are made neutral. The log's out-of-reach count, which the reader is not shown, counts it.

**Consequence.** Who-can-read and explain-absent answer it as an unknown id too.
