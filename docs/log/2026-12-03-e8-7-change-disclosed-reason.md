---
date: 2026-12-03
author: claude-agent
type: change
card: E8.7
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/findings.ts
supersedes: none
---

**What.** A listed finding's message and evidence come from its lint event as visibleEvents shows it to the viewer, not from the raw reason.

**Why.** Review finding E8.7-7: a later narrowing of lint reasons in visible.ts would otherwise not reach the findings route.

**Result.** No answer changes today (no rule narrows a lint reason); the core suite passes.

**Consequence.** Nothing else.
