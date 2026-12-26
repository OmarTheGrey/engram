---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV34
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/mcp/src/running-calls.ts
  - packages/mcp/src/transports.ts
  - packages/mcp/test/session-drain.test.ts
supersedes: none
---

**What.** The first form of the drain leaked: every answered call left a callback on its session's promise, holding a copy of its request, body included, until the session ended. The recheck measured 649 MB held after 1,000 calls of 200 KB, against 254 MB before.

**Why.** One promise lived as long as the session and each call added a listener to it; a promise that never settles never lets one go.

**Result.** Each running call has its own way to be given up, removed when it is answered, and no body is copied. At most as many ended sessions wait as may live; past that the longest waiting is given up. A client's own DELETE now tells its running calls that their outcome is not known. Each is tested, the empty set after 51 calls included.

**Consequence.** What the 254 MB were is the finding beside this one.
