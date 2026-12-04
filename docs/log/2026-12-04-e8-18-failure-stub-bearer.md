---
date: 2026-12-04
author: claude-agent
type: failure
card: E8.18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/mcp-server-source.test.ts
supersedes: none
---

**What.** The first authority-key tests saw every /viewer call as unauthenticated.

**Why.** A test transport replaces the fetch the client builds, so it sees a request before the bearer is set; and each client built a fresh stub counter.

**Result.** The stub answers in call order with one counter across clients.

**Consequence.** nothing beyond the fix.
