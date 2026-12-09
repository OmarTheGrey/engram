---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW18
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/skill/engram/references/loops.md
  - packages/mcp/test/skill-examples.test.ts
supersedes: none
---

**What.** The skill's hold loop failed its example test after the fold: `twin_hold` with an asker answered a plan where the example expected the mark set, and `tools.md` was stale after the rebase took the base's copy.

**Why.** An agent's mark is now a person act, so its first call is the plan.

**Result.** The loop gained the confirm step and its prose names core's plan, the clause and the notice list; `make skill` regenerated `tools.md`; both tests pass.

**Consequence.** None beyond the loop.
