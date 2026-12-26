---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV65
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/hook.ts
  - packages/cli/test/hook-time.test.ts
  - packages/core/src/plane/bypass.ts
supersedes: none
---

**What.** A command the hook had already blocked could still outlast it, on its way into the log.

**Why.** The hook opened the log before it decided, since card E8.4, and recorded a block before it answered. A Postgres log may take 60 seconds to open. The line kept of the command was made by a pattern that grew with the square of a run of spaces, 1.7 seconds for 32,000 of them (since 2026-10-25).

**Result.** The hook decides first and opens no log for a call that goes on. A separate process records a block, waited for 5 seconds at most. What is kept is read from a bounded part of the command, each run of space once.

**Consequence.** A log that is locked, slow or silent still blocks in time, and the reason says that the record was not seen made.
