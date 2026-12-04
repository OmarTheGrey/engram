---
date: 2026-12-04
author: claude-agent
type: change
card: E8.19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/mcp-install.ts
  - packages/cli/test/mcp-install-review.test.ts
  - packages/mcp/skill/engram/SKILL.md
  - docs/decisions/XXXX-installing-engram-into-any-harness.md
supersedes: none
---

**What.** The review fix pass of card E8.19's phase A: the seven items the orchestrator set, each with a test that fails without it.

**Why.** An independent review of the installer and the skill's draft, its probes run against this branch.

**Result.** 23 of the 27 new installer tests fail against the phase A code (the four that pass are the two junction tests, a control case and a Python read-back); the skill test's new case fails against the phase A text. `pnpm exec vitest run --project @engram/cli` and `--project @engram/mcp` pass. Item 8 (both actors in the report under delegation) is phase B's.

**Consequence.** Phase B waits for card E8.18.
