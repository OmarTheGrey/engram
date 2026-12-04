---
date: 2026-12-04
author: claude-agent
type: failure
card: E8.18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/test/agent.test.ts
supersedes: none
---

**What.** The first confirmed memory_reject test expected an allow and got engram/approval/off.

**Why.** Medium sets no approval block (finding medium-reject-off).

**Result.** The test asserts the plane's deny after the token and the token rules; a retire through the token is tested on a finding instead.

**Consequence.** nothing beyond the fix.
