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
  - packages/mcp/skill/rules.md
  - packages/mcp/src/agent/tools.ts
  - docs/decisions/0060-mcp-agent-profile.md
  - packages/mcp/test/skill.test.ts
supersedes: none
---

**What.** The skill's rule 5, its always-loaded rules pointer and `memory_context`'s stated limits (E8.18's `LIMITS`) said a deny or a hold is final, contradicting the owner's acceptance the skill teaches (ADR 0049, ADR 0060 decision 4).

**Why.** Found by the second review of 2026-12-04 (N3).

**Result.** All three now say: a deny is final for this session; a hold is final too, unless it is your own write in your person scope and you checked it yourself, then accept it with its confirm token. ADR 0060 has a dated clarification of decision 4. The instructions and the c7 profile's bytes are unchanged. A test holds the three to one wording.

**Consequence.** None.
