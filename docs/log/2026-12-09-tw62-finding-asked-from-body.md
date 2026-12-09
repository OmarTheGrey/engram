---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW62
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/server/src/routes.ts
  - packages/core/src/policy/person-acts.ts
  - packages/server/test/person-acts-review.test.ts
supersedes: none
---

**What.** Review finding 4: the clause's "which the person accepted when the client asked them" was written from an `asked` field in the request body, so any HTTP caller could claim the person's acceptance.

**Why.** Only the in-process MCP session records the client's elicitation answer itself.

**Result.** The route context carries `inProcess` (no auth configured). Over HTTP, an `asked` becomes `claimed`, worded "which the calling surface says the person accepted when its client asked them"; `clauseIn` reads both and tells them apart. Tested over credentials and in process.

**Consequence.** An auditor can tell a recorded acceptance from a surface's word.
