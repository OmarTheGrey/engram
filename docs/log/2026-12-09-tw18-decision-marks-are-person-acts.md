---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW18
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/hold.ts
  - docs/decisions/0071-every-person-act-through-the-mcp.md
supersedes: none
---

**What.** An agent's review-first mark is a person act on a plan, as its clearing, a release, an edit and a decline are; not a governance act with no plan.

**Why.** ADR 0071 decision 2 makes an agent's withhold with no end a person act, beyond its bound; a mark has no end either. A plan and a notice cost the person nothing, and keep every hold act on one list.

**Result.** `plans.holdMark` names what the mark holds; a mark set again is answered unchanged, nothing appended, plan or none.

**Consequence.** An agent that marks answers review-first leaves a notice, as one that clears a mark does.
