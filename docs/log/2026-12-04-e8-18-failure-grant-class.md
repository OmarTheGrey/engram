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

**What.** The first delegated grant test failed: the plane denied the grant under engram/write/grant.

**Why.** A grant must name a class (ADR 0021); the test's grant did not.

**Result.** The test and the tool's example now give a class; the description says a grant names one.

**Consequence.** nothing beyond the fix.
