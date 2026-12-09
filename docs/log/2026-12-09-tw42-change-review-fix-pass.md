---
date: 2026-12-09
author: claude-orchestrator
type: change
card: TW42
chapter: implementation
pillar: distill
hypothesis: none
evidence:
  - packages/core/src/distill/person-content.ts
  - packages/core/src/dogfood.ts
  - packages/core/src/events.ts
  - packages/core/src/plane/procedures.ts
  - packages/mcp/src/agent/tools.ts
  - packages/mcp/test/agent-fixes.test.ts
  - packages/mcp/skill/engram/references/refusals.md
  - "make test-one T=packages/core/test/unit/distill/person-content.test.ts"
supersedes: none
---

**What.** The review fix pass of card TW42 closes: `engram/promote/person-content` on the dogfood rule list (blocking); the MCP admission tested under delegation with a confirm token, its deny and the item left a candidate (blocking); the refusal in the skill's `refusals.md` with a tested example; folding against laundering; only the person's own items compared (TW16); the scope read instead of the projection; `admission` on every procedure check; the `next:` line reconciled with ADR 0046.

**Why.** The review found each.

**Result.** Gates in the PR. Pilot-run code edited: `packages/core/src/distill/person-content.ts`, `plane/promote.ts`, `plane/procedures.ts`, `events.ts` (a new reader), `dogfood.ts`. Registered bytes: the option is absent everywhere, so nothing is gathered; the D3 and D4 fixture replays give every status with zero new calls, and `research/results/h5-procedure-scan.json` reproduces its MANIFEST sha256; none moved.

**Consequence.** The hold is reachable and explained on every surface.
