---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV69
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/db/backends.ts
supersedes: none
---

**What.** One Postgres test of the whole core suite failed because the schema it was to create was there already. It passes alone.

**Why.** A test schema is named by the process id, the worker's slot and a counter that starts at zero in each process. Vitest starts a process per file, and Windows gives an ended process's id to a new one, so in a run of some 290 files two can share a name when the first was stopped before it dropped its schema.

**Result.** Read from the name and the error, not reproduced: three runs of the file alone passed. The card touches none of it.

**Consequence.** A failure that says a schema already exists is this, and is rerun alone. A random part in the name would end it; that is left for the next round.
