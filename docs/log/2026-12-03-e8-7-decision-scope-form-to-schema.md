---
date: 2026-12-03
author: claude-agent
type: decision
card: E8.7
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/view/src/findings.ts
  - packages/ui/test/findings.test.ts
supersedes: none
---

**What.** The view no longer copies core's scope pattern; a draft passes the scope on and the server answers 400 for a malformed one.

**Why.** Review finding E8.7-9: two copies of one pattern drift, and `@engram/view` may import only the generated client's types, which carry no runtime pattern.

**Result.** The move form offers only the viewer's member scopes, so the 400 is reached only by a hand-made request.

**Consequence.** Nothing else.
