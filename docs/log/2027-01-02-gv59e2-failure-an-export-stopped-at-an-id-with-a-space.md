---
date: 2027-01-02
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/mcp/src/agent/tools.ts
  - packages/mcp/test/answer-bytes.test.ts
  - packages/mcp/test/mcp.test.ts
supersedes: none
---

**What.** The cursor of a paged export, as the review's fix first had it, was joined text read back by a pattern. An id may hold a space, a bar or a newline; a page that ended at one gave a `next_after` the next call refused, so that export could not be finished.

**Why.** The tests used ids the plane mints, and changed the route's answers rather than a store.

**Result.** The cursor is its parts as JSON in base64url, compared part by part and by code unit; a malformed one is refused. Pages of one row pass over six such ids, two of them a lone surrogate apart. Over stdio and a files store, a file added and an item erased between two pages lose nothing.

**Consequence.** No separator is put between ids in anything read back.