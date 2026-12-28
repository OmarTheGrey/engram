---
date: 2026-12-28
author: claude-orchestrator
type: decision
card: GV68
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/log/run.ts
  - docs/decisions/0038-tamper-evident-log-that-keeps-erasure.md
supersedes: none
---

**What.** A file holds at most 50,000 entries and 2^26 characters of JSON. A run walks the whole log before its first part and before its last commits, and carries its first walk on.

**Why.** Two whole walks a part would grow with the square of the log. A part instead checks what was appended since, and its own rows against what the walk read: a rollup's by their chain links, a seal's by a digest of every row.

**Result.** On the scale log a rollup's file reaches the characters first, at about 30,000 read events. The time of the million-event run is in `docs/log/2026-12-28-gv68-finding-million-events.md`.

**Consequence.** A row changed in the database after the first walk, in a range still to be cut, stops the run before that part is signed. One changed elsewhere is in no later file, where the last walk finds it if still changed.
