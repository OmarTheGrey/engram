---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV4
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/principal.ts
  - packages/core/src/events.ts
  - docs/tasks/GV8.md
supersedes: none
---

**What.** The reach epoch is one number for the whole log, as ADR 0072 decision 7 sets it. Whether an asker's read is served from its snapshot, and so how many statements it runs and how long it takes, therefore moves with any reach-changing event, including a write in a scope the asker cannot reach. Answers do not move: the property shows them byte for byte.

**Why.** A miss is a rebuild of the asker's own reach, so its cost depends on what the asker reaches, but its occurrence tells that someone changed something since the asker's last read.

**Result.** One bit of activity per read, seen by timing only; open.

**Consequence.** For card GV8 (timing parity): partition the epoch by the scopes and grant holders an event touches, so a snapshot is dropped only by events within its asker's reach, or state the bit as a limit.
