---
date: 2026-12-13
author: claude-orchestrator
type: change
card: GV1
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/guard.ts
  - packages/core/test/unit/plane/guard.test.ts
  - packages/server/test/guard-route.test.ts
  - packages/cli/test/guard.test.ts
  - docs/decisions/0060-mcp-agent-profile.md
supersedes: none
---

**What.** Card GV1: `Plane.guard` over the read path, split at its five stages, capped before the explanation rows; `PlaneDeps.timer`; the reason's `; guard` clause (`readGuard`); POST /guard, whose answer has no event; the opener's background adoption; `memory_guard` in a new `govern` toolset; `engram guard` and the read screen's G; the skill's loop; probes in every closed list.

**Why.** ADR 0073, decisions 3, 6 and 7; the Govern plan's phase 0.

**Result.** Pilot-run code edited: `packages/core/src/plane/read.ts`, `read-reason.ts`, `plane.ts`, `packages/core/src/export/otel.ts`, `packages/server/src/routes.ts`, `contract.ts`, `workspace.ts`. Registered bytes: the plan's rule 7, second case: a plain read runs its statements unchanged and its reason is byte for byte today's (`read-reason.test.ts`); the 14 `RUNNER_FIXTURES` replays and `make bench BENCH=gatemem` made zero new calls; only `research/results/h1-leakage.json` moved (`2026-12-13-gv1-measurement-leakage`). No policy option, no `schema_version` bump.

**Consequence.** Cards GV2, GV7, GV31 and GV35 build on `GuardResult`.
