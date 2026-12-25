---
date: 2026-12-25
author: claude-orchestrator
type: change
card: GV34
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/policy/audience.ts
  - packages/core/src/items.ts
  - packages/cli/src/mcp.ts
  - packages/server/test/leakage.test.ts
  - docs/tasks/GV34b.md
  - docs/tasks/GV26.md
supersedes: none
---

**What.** The first review's three blocking findings closed, each by a test that failed first: the audience judged per item (gv34-failure-audience-judged-per-item), no directory over the MCP's HTTP transport (gv34-failure-mcp-http-no-directory), and probes that were refusals (gv34-failure-audience-probes-refused). Also: `--audience-keys` refused with `--tools c7`; card GV34b opened for the why-not's audience; card GV26's file now names the audience's three stated limits, which it did not.

**Why.** The review of 2026-12-25.

**Result.** Pilot-run code edited: `packages/core/src/items.ts`, `plane/read.ts`, `policy/clearance.ts`, `policy/evaluate.ts` (the grant's liveness test named, its rule unchanged). Registered bytes: gv34-finding-registered-bytes-again.

**Consequence.** The two limits the review accepted stay stated, not closed.
