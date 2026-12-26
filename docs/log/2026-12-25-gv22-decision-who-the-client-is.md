---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV22
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/admission.ts
  - packages/server/src/keys.ts
  - packages/server/test/key-limits.test.ts
  - docs/decisions/0042-verified-actors.md
supersedes: docs/log/2026-12-25-gv22-decision-wrong-key-limits.md
---

**What.** `--trusted-proxy <address>` names the TLS proxy, whose own last hop of X-Forwarded-For is then the client. Without it a loopback peer is not limited as a client. The id limit is per id and client. An IPv6 client is its /64. At most 2 keys are hashed at once and 256 wait.

**Why.** Every client shares the proxy's address. A share kept for known ids would tell them from unknown ones. One IPv6 host commonly holds a whole /64, so counting whole addresses limits nothing.

**Result.** The lead's words of 2026-12-13: "close all the open questions using your best judgement give nyour knowledge of the project".

**Consequence.** Behind a proxy nobody named, wrong keys for a known id still make its holder wait until its key is verified once, and a flood faster than two hashes at a time fills the line. The server and doctor say the first.
