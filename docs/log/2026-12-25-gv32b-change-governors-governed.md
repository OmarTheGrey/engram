---
date: 2026-12-25
author: claude-orchestrator
type: change
card: GV32b
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/governance.ts
  - packages/core/src/policy-stamp.ts
  - packages/server/src/governance.ts
  - packages/server/src/routes.ts
  - packages/cli/src/registry.ts
  - packages/mcp/src/agent/tools.ts
  - packages/view/src/view.ts
  - packages/core/test/unit/plane/governance.test.ts
  - packages/cli/test/policy-history.test.ts
supersedes: none
---

**What.** Card GV32's behaviour half. A governed opener records a policy change and a served surface each changed membership, one gate event each with its head in one transaction; every event names its policy's sha256. `POST /policy/history`, `engram policy history`, the MCP tool `memory_policy_history` (two skill examples) and the inspector's timeline show them.

**Why.** ADR 0073, decisions 13 and 17: who governs is governed.

**Result.** The acceptance test failed first and passes on both backends. A policy and a key file edited between two starts both appear, and `engram log verify` stays OK.

Pilot-run code edited: `events.ts`, `plane.ts`, `plane/write.ts`, `receipt.ts`, `reason-context.ts`.

Registered bytes: unchanged; the 19 runner fixtures and the GateMem bench replay with zero new calls, their 69 output files equal to 12bc04320's, since no research handle sets the option. Presets untouched.

**Consequence.** Card GV33 records its imports through `recordMemberships`.
