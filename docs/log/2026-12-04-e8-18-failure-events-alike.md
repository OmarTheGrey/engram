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

**What.** memory_events with an item_id answered an offboarded member differently for its own erased item than for a missing id.

**Why.** That is POST /events' own visibility (redacted events of the member's erased items), which the HTTP suite characterises; the tool only filters it.

**Result.** memory_events left the alike pairs, with the reason in the test.

**Consequence.** nothing beyond the fix.
