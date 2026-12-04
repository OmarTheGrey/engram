---
date: 2026-12-04
author: claude-agent
type: failure
card: E8.18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/test/leakage-agent-profile.test.ts
supersedes: none
---

**What.** The denied-against-missing comparison failed for memory_reject on all probe actors.

**Why.** Each plan carries a fresh random UUIDv4 token, which the comparison did not blind.

**Result.** The comparison blinds UUIDv4 tokens beside UUIDv7 ids.

**Consequence.** nothing beyond the fix.
