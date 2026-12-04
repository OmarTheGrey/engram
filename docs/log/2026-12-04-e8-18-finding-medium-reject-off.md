---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.18
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/core/policies/medium.yaml
  - packages/mcp/test/agent.test.ts
supersedes: none
---

**What.** Under the medium preset memory_reject is always the plane's deny, engram/approval/off.

**Why.** Medium sets no approval block, so a refusal has no route (ADR 0053); a promotion's hold there is ADR 0026's review, decided by approve.

**Result.** The test asserts the deny after the confirm token; the reject's allow path is covered by card E8.8's tests on a routed policy.

**Consequence.** The skill should tell an agent to read memory_approvals before rejecting.
