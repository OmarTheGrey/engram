---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/test/skill-calls.ts
  - packages/mcp/test/skill-calls.test.ts
supersedes: none
---

**What.** The example parser skipped silently a fence naming engram-call in any other form (a space, a title, four backticks, tildes, another case) and kept the last of a key given twice; the classifier read a state-changing answer with no decision as allow.

**Why.** An example that is skipped or misread would pass while teaching nothing; found by the second review of 2026-12-04 (N4, N5).

**Result.** Each such fence and a repeated key now fail the parse; a state-changing tool must name a decision (its own, its event's, or one decision of all of a supersede's applied closes), or the class is `no decision`. Seven tests fail on the earlier code; every example still runs.

**Consequence.** None beyond the tests.
