---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV4
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/events.ts
  - packages/core/src/db/migrate.ts
  - packages/core/test/property/principal-snapshot.test.ts
supersedes: none
---

**What.** The epoch moves on every allowed write, update, promote, retire and evict, and on every allowed `gate` event whatever its rule; never on a read, a lint, a blocked bypass, or a denied or asked event. A log's first event writes the row (-1 when it changes no reach), as does any event after rows written outside appendEvent; the row is missing only from an empty log, and missing from a log with events it is not trusted.

**Why.** Classing `gate` wholesale errs towards a rebuild: no governance act can leave a snapshot stale. A row on every non-empty log lets a log of reads alone keep its snapshots.

**Result.** Under the lead's delegation of 2026-12-03.

**Consequence.** A new `gate` rule needs no classing; a new op fails a test until classed.
