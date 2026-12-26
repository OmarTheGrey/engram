---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV36
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/gateway.ts
  - packages/gateway/src/guard.ts
  - packages/gateway/test/limits.test.ts
  - packages/gateway/test/credentials-live.test.ts
supersedes: none
---

**What.** On card GV34's head the gateway passes card GV22's admission control to the server's app it holds, takes `--guard-admission` and `--trusted-proxy`, and records the policy and the memberships it runs under, as `engram serve` does (card GV32b).

**Why.** An option the gateway does not pass is missing in silence (`gv36-decision-options-passed`).

**Result.** Tests hold: a full queue is 503 and an asker past its rate 429, each with Retry-After, under `--noninterference` too; a caller who leaves the queue costs no model call, though its guard still runs and is recorded; a wrong key counts once and against its own client, though the credential is checked twice; a key or subject narrowed between two requests on one connection is obeyed at the second. The gateway's other source is the reviewed head's, byte for byte.

**Consequence.** Card GV21's lease follows when that card is under this one.
