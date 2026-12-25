---
date: 2026-12-26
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
  - docs/serving.md
supersedes: docs/log/2026-12-25-gv22-decision-who-the-client-is.md
---

**What.** Without `--trusted-proxy` no client is told apart. A key turned away from the full line is told the line's real wait, learned from the hashes that ran. A key that just failed is answered from memory: its SHA-256 digest only, the last 1,000, until the key file changes. A guard whose wait ran out takes no turn.

**Why.** The first is the recheck's R1. An agent retrying one dead key used up its colleagues' limit at the same address. A refusal needs no turn of the event loop, and under starvation turns are what is short.

**Result.** The lead's words of 2026-12-13: "close all the open questions using your best judgement give nyour knowledge of the project".

**Consequence.** An operator's page, `docs/serving.md`, holds what stays open.
