---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV36
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/gateway/src/app.ts
  - packages/cli/test/gateway.test.ts
supersedes: none
---

**What.** A client that hung up mid-reply made the gateway print an internal error.

**Why.** The stream was closed by the cancel while a read of the upstream was still under way, and the read then closed it again.

**Result.** Seen only over a real socket: the in-process test of the same case passed. The stream now drops what arrives after the caller has left.

**Consequence.** The case is tested over a socket, with the gateway's error output checked.
