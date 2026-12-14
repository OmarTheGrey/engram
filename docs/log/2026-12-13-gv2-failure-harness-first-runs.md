---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/bench/open-loop.ts
  - packages/core/bench/guard.ts
  - packages/core/test/bench/guard-harness.test.ts
supersedes: none
---

**What.** Three faults in the harness's first tries. (1) Sends were up to 12 ms late: the client slept on a timer until 3 ms before each, and a Windows timer can fire 15.6 ms late. (2) An overloaded run at 100,000 items kept serving its queue for 14 seconds: the message telling the main thread to refuse it waited behind that backlog. (3) Two requests failed with no status: a keep-alive socket was reused as the server's idle timeout closed it.

**Why.** Found in a tiny run's samples.

**Result.** (1) The client yields with setImmediate for the last 17 ms. (2) The stop is a shared-memory flag read before each plane call; the run now ends in about 3 seconds. (3) The client drops idle sockets after 4 seconds. The harness test checks the first two.

**Consequence.** Send lag stays in the samples; its p99 is reported.
