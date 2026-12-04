---
date: 2026-12-04
author: claude-agent
type: failure
card: E8.20
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/tools.test.ts
supersedes: none
---

**What.** Every block of the tool tests passed but the file failed at cleanup with EBUSY on the log's files.

**Why.** A scripted edit that registered each connection for closing matched nothing after the formatter had wrapped the line, so no connection was closed and Windows kept the log locked.

**Result.** The registration was added by hand; every later scripted edit asserts that its text was found. A minimal reproduction showed the connection itself closes cleanly.

**Consequence.** Scripted edits in this card fail loudly when they miss.
