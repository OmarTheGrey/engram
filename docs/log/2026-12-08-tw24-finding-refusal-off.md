---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW24
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/ui/test/approvals-batch.test.ts
  - packages/mcp/test/approve-batch.test.ts
supersedes: none
---

**What.** Two gaps the surface tests found. Under a policy with no approval block (the medium preset), a batch reject is one deny per request (`engram/approval/off`), so the inspector's panel now offers Reject only when the plan says refusal is on. And the batch tool's result named no decision, so the skill's example could not tell success from failure; it now carries `decision`: allow, deny or partial.

**Why.** The core tests ran under a policy with routes, where refusal is on.

**Result.** Both covered by the new UI and MCP tests; under `--authority model` the plan admits no acceptance and the tool decides nothing.

**Consequence.** None for core.
