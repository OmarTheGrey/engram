---
date: 2027-01-02
author: claude-orchestrator
type: failure
card: GV59
chapter: discussion
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/doctor.ts
  - packages/cli/test/doctor.test.ts
supersedes: none
---

**What.** Doctor's Mem0 check was moved into a thread, since loading Mem0's 350 files holds the main one for 0.2 to 0.6 seconds. It was taken back.

**Why.** Run many times in one process (packages/cli/test/doctor.test.ts), the process ended with an access violation (0xC0000005). Mem0 loads `better-sqlite3`, a native module, and the crash came only with the thread.

**Result.** The check runs on the main thread again, begun after the log's lines are out and while git works in its own processes. The same file then passes.

**Consequence.** A command that says what is wrong with an installation must not be able to crash for speed. The time Mem0 takes to load is its own; a process of its own would cost about as much as it saves.
