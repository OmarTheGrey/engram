---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.19
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/skill/engram/references/loops.md
  - packages/mcp/skill/engram/SKILL.md
  - packages/mcp/test/skill.test.ts
  - test/e2e/mcp-install.e2e.test.ts
supersedes: none
---

**What.** Three gaps: the self-acceptance example accepted an injection-screen hold, SKILL.md's supersede step did not say its accept answers a plan first and named erase and import as acts the server lists, and the e2e case did not check the approval file.

**Why.** Found by the second review of 2026-12-04 (N7, N8, N9).

**Result.** The acceptance example now runs on a policy whose person scope requires review, with a line that an injection-screen hold is the one to accept last and only after reading it; section 4 names the plan and token; erase and import are said to arrive with card E8.20; the e2e case asserts `enabledMcpjsonServers` is `["engram"]`. The skill tests fail on the earlier text.

**Consequence.** None.
