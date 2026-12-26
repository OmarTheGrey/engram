---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/src/agent/tools.ts
  - packages/mcp/test/log-lost.test.ts
  - packages/core/src/db/landed.ts
  - packages/core/test/unit/plane/after-commit.test.ts
supersedes: none
---

**What.** Two faults in the third review's fix, found by rereading it before it was handed over. `memory_write` took any `item_id`, so an agent could have named an item of its person's and written over it: medium allows a rewrite at the same version. And the ids of what a call had recorded included a retention sweep's, which may have retired an item withheld from the asker, whom card GV31 has no surface tell.

**Why.** Each was added to make one answer safer, and was not asked what else it opened.

**Result.** An id counts only when this session was given it for a call of its own whose outcome was not known, and only until that is known. A sweep's events are left out, and the words where none is named still allow for some. Tests hold both.

**Consequence.** None in a merged version: neither was committed to one.
