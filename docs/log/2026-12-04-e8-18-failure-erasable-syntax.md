---
date: 2026-12-04
author: claude-agent
type: failure
card: E8.18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/src/agent/kit.ts
supersedes: none
---

**What.** The first typecheck refused the confirm-token class.

**Why.** Constructor parameter properties are not erasable syntax, which the repository's tsconfig requires.

**Result.** Plain fields assigned in the constructor.

**Consequence.** nothing beyond the fix.
