---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV24
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/view-as.ts
  - packages/core/src/plane/read.ts
  - packages/core/test/property/view-as-parity.test.ts
supersedes: none
---

**What.** View as told a viewer by its time that another person's item was granted to the actor viewed. The independent review measured about 1.12 against 0.98 ms, twice, over 800 runs.

**Why.** The items a grant admits were decided and ranked, then dropped. The parity test written for it found more: the viewed actor's own withholds were read and its reach counted, so their number moved the work too, for any actor a viewer cared to describe.

**Result.** Such an item is now no candidate, by its scope and owner alone, and view as reads only the withholds of the scopes of the viewer's own items and counts no reach. Statements, rows, bodies, hashes and admissions are equal over pairs of logs, on SQLite and Postgres.

**Consequence.** A decision made for a described actor needs its own parity test: card GV8's covers the asker's.
