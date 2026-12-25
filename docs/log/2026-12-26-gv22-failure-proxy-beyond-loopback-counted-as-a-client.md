---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV22
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/admission.ts
  - packages/server/src/keys.ts
  - packages/server/test/key-limits.test.ts
supersedes: none
---

**What.** Recheck finding R1: on a server beyond loopback that named no proxy, a stranger's 5 wrong keys a second made other holders' first use wait a median of 35.5 seconds and 118 at worst, against 0.1 on loopback.

**Why.** My fix for B2 exempted a loopback peer only. Beyond loopback ADR 0042 requires a proxy, so the one peer is always the proxy; I had only written a warning for it.

**Result.** The trickle test from 10.0.0.5 and from an IPv6 proxy failed first with all 40 holders refused, then passed. With no proxy named no peer is a client; the cap of two hashes at once bounds the cost.

**Consequence.** What remains is in `docs/serving.md`, the page an operator reads.
