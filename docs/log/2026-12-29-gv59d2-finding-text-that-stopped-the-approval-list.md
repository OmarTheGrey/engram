---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV59d2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/db/stored-json.ts
  - packages/core/src/plane/request-events.ts
  - packages/core/test/unit/plane/approval-moves.test.ts
supersedes: none
---

**What.** On Postgres one request whose text held half a surrogate pair or the character zero would have failed every list of its scope.

**Why.** Postgres decodes a whole JSON text before it gives any field of it, and has no form for either. SQLite reads both, and refuses text nested deeper than a thousand levels.

**Result.** The queue's statements read a body only through the form card GV59d1 made for its guard, extended to the fields an event has. What they choose is judged again on the true row. Tested with contents, references and refusal notes, on both databases, sealed and not.

**Consequence.** An act on one item now also reads one row about what its owner keeps back, as wide whatever that is, where it read one for each.
