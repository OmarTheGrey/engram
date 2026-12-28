---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV67
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/db/migrate.ts
  - packages/server/src/workspace.ts
supersedes: none
---

**What.** `migrate` does not refuse a log newer than the Engram that runs it. The review found it; it is older than this card.

**Why.** It applies the migrations the log lacks and does not look for ones it does not know. The shared opener refuses such a log (`logRefusal`); code that opens a log by `migrate` alone does not.

**Result.** Main's version wrote items into a migrated log with an empty scope and class in the projection's columns. No guard returns them, since they are in no scope anyone reads. Their events are whole.

**Consequence.** Not fixed here: it gets a card of its own.
