---
date: 2026-12-13
author: claude-orchestrator
type: finding
card: GOVERN-PLAN
chapter: discussion
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/govern-plan.md
  - packages/ai-sdk/src/index.ts
  - packages/server/src/auth.ts
  - packages/cli/package.json
  - docs/compliance/README.md
supersedes: none
---

**What.** The product review of the Govern plan found no buyer, no way into an existing stack, and a guard reachable only as a tool the model may choose not to call.

**Why.** A product must say who buys it and how a team adopts it.

**Result.** Checked against the files, each held: the plan and cards named no buyer, install, gateway or identity provider; no card wired the guard into the AI SDK middleware, the kit or pi's recall; clearance was per reader level only; no token claim sets a membership (`auth.ts`); team memory starts empty; arms A and B gave the model every item; the CLI package is private. One unmarked claim was too broad: the code is Apache-2.0 apart from `packages/twin-agpl`, which declares AGPL-3.0.

**Consequence.** Cards GV33, GV35 to GV38 and GV41; GV10 and GV14 amended; the plan's "Who it is for".
