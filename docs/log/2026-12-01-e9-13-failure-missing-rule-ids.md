---
date: 2026-12-01
author: claude-agent
type: failure
card: E9.13
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/dogfood.ts
supersedes: none
---

**What.** The whole core project failed one test: the dogfood report's fixed rule list lacked the two new rule ids.

**Why.** Its test reads every `engram/` id in core's source.

**Result.** Both ids added; 55 dogfood tests pass.

**Consequence.** Nothing.
