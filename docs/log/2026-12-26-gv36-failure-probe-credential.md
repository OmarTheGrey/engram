---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV36
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/tools/gateway.ts
  - packages/cli/test/gateway.test.ts
supersedes: none
---

**What.** `engram_gateway_probe` could hand the session's credential to the agent that called it.

**Why.** It took a loopback URL from the agent, which could listen on that port, and it repeated an answer's words.

**Result.** It now takes no URL: the operator's `ENGRAM_GATEWAY_URL`, or port 7315 on this machine. The credential is taken out of all it says.

**Consequence.** A process of the same user that takes port 7315 before the gateway does is not stopped; one of that kind can read the environment as well.
