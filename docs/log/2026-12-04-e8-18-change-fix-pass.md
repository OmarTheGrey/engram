---
date: 2026-12-04
author: claude-agent
type: change
card: E8.18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/test/agent-fixes.test.ts
  - packages/server/test/delegation.test.ts
  - pnpm exec vitest run --project @engram/mcp
supersedes: none
---

**What.** The review fix pass of card E8.18: findings 1 to 9 fixed or decided, each with a test that fails without its fix, and the ConfirmTokens kit and the extraTools contract documented for card E8.20.

**Why.** The independent review and the orchestrator's decisions on each finding.

**Result.** Sixteen mutants, one per fix, each failed its test and was restored (the report lists them). The agent profile's descriptions take 6,358 characters, the instructions 2,039.

**Consequence.** Card E8.19's skill teaches the tokens and what delegation allows.
