---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV34
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/commands.ts
  - packages/cli/test/guard.test.ts
  - packages/mcp/src/agent/tools.ts
  - packages/mcp/test/audience.test.ts
supersedes: none
---

**What.** The second review: `engram guard "..." --audience "$TEAM"` with the variable unset, or only commas, was answered as if no audience were named, exit 0. An operator who meant to protect an answer got the unprotected one and no word of it.

**Why.** Blanks were dropped when the flag was split, and an empty list is, by the card, the guard without an audience.

**Result.** A test failed first. The command line refuses an `--audience` that leaves any name empty, exit 2, recording nothing; `person:ana,` too, since an unset variable after a comma loses one person the same way. The API keeps the empty list; `memory_guard`, given one, now says that the answer was for the asker alone.

**Consequence.** This card's own test of a trailing comma changed with it: it had expected the comma to be ignored.
