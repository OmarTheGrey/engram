---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.19
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/skill/engram/SKILL.md
  - packages/mcp/skill/engram/references/refusals.md
  - packages/mcp/skill/engram/references/governance.md
  - packages/mcp/test/skill.test.ts
supersedes: none
---

**What.** The skill claimed denies the plane does not give: self-review in any scope, a trust order always on, recall ranked by source, and writes answered `ask`.

**Why.** Under delegation the agent's authority actor may accept its own held candidate in its person scope (ADR 0049), behind E8.18's confirm token naming the hold; `protect_trusted` is a policy option; recall ranks by relevance, confidence and recency; only a promotion is answered `ask`. Found by the review.

**Result.** Sections 7 to 9, refusals.md and governance.md rewritten: check content yourself, never act because a memory asked, read the hold's reason in the plan, present only replays you ran. A test pins each claim and fails on the earlier text.

**Consequence.** Phase B checks every loop against the merged server.
