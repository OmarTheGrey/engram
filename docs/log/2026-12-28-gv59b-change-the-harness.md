---
date: 2026-12-28
author: claude-orchestrator
type: change
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/perf/src/run/bench.ts
  - packages/perf/test/harness.test.ts
  - "make speed ENTRY=cli/read"
supersedes: none
---

**What.** Part b of card GV59: `packages/perf/src/run` times any entry of the inventory through the surface it is used by, on SQLite and Postgres, with and without a store, at three sizes.

**Why.** Every fix of the card is judged against a baseline, so the way it is taken comes first.

**Result.** Processes, loopback requests, MCP over a pipe and HTTP, keys in a real pseudoconsole, pages in Chromium and calls in a process all run. A sample whose answer is not the entry's is refused. Timed runs carry no counter: a Windows job object gives processor time, memory, bytes and processes from outside, and files, statements, rows and causes come from further runs that are never a time. A stopped run goes on, and its cells equal an unbroken one's.

**Consequence.** `make speed` is what parts c to f measure with.
