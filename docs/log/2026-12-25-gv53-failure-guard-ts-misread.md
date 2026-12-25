---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV53
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/GV53.md
  - packages/core/bench/guard.ts
supersedes: none
---

**What.** The orchestrating notes asked for "a deadline option where guard.ts lacks one". The card's second attempt read that as the guard's callers without a deadline (the kit, the AI SDK middleware, pi) and left the point to card GV35. The third attempt traced it to the backlog's row for card GV7's cells: the file is card GV2's latency harness, packages/core/bench/guard.ts, not packages/core/src/plane/guard.ts.

**Why.** Two files share the name, and the note was not followed to its source before the row was classed.

**Result.** Row 45 is corrected and the option built.

**Consequence.** A triage row cites the entry or file its point came from, by full path.
