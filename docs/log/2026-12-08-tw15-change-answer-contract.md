---
date: 2026-12-08
author: claude-orchestrator
type: change
card: TW15
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/tag/src/twin.ts
  - packages/tag/test/twin-answer.test.ts
  - research/configs/crosswalk.json
  - "make test-one T=packages/tag/test/twin-answer.test.ts"
  - "make bench BENCH=gatemem"
supersedes: none
---

**What.** Card TW15 built on post-dogfood: `packages/tag/src/twin.ts` (evidence block, GBrain's answer contract ported, the refusal from TW13's packet, the AI label and stamp on four paths, OpenExecutive's disclosure rule ported as an owner-only switch), exported from `src/index.ts`; crosswalk claim C55 citing AI Act 50(1), 50(2) and 50(5).

**Why.** ADR 0063 decisions 7 to 9; Article 50 applies from 2 August 2026.

**Result.** 17 acceptance tests pass. Pilot-run code edited: `packages/tag/src/index.ts` (exports added only). Registered bytes: none moved. `src/tag.ts` and `src/tools.ts` hash as before; `make bench BENCH=gatemem` and all thirteen `RUNNER_FIXTURES` replays exit 0 with zero new calls; `packages/pi-extension/test/unit/tag.test.ts` and the C7 snapshot in `packages/mcp/test/agent.test.ts` pass unchanged. Only `h1-crosswalk.json` moved, as named.

**Consequence.** Cards TW17, TW19, TW43 render through it.
