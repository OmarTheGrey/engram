---
date: 2026-12-06
author: claude-orchestrator
type: decision
card: TW11
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/core/test/unit/plane/withhold.golden.json
supersedes: none
---

**What.** The read path reads the `withholds` table only once its handle's mark of the log (read.ts, `logHead`, which every read already runs under the lock through `accessTime`) has seen an allowed withhold or pause event.

**Why.** Card TW11's Guard: a read with no withhold row must be byte for byte what it was, and the plane-overhead budget (card X15) compares each read's query count. A row is only ever set in the transaction that appends such an event, so the mark is never behind the table, on any handle.

**Result.** A log that never held a withhold runs no statement a read did not run before; with no row in force the check is absent. The acceptance test's golden, written by main's code at 21f37396, reproduces byte for byte.

**Consequence.** Other callers read the rows through `withholdLookup`, which refreshes the mark first.
