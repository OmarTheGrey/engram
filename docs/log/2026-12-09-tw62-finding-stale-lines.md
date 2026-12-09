---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW62
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/slots.ts
  - packages/mcp/skill/engram/references/loops.md
  - packages/mcp/README.md
  - README.md
supersedes: none
---

**What.** Review finding 5: lines that still said only the person may do an act the card opened (loops.md lines 380 and 382, `policy/withhold.ts` line 211, and on a repo-wide grep the slot rules' reasons, the interview, offboarding, grants, the declare route's summary, the inspector's data, pi's interview prompt, `packages/mcp/README.md` on four tools and three README entries).

**Why.** Text that contradicts the behaviour misleads the model and the reader.

**Result.** Each reworded to name the agent's planned act; two tests' expected reasons follow. The terminal interface's profile comment on the person's own confirmation was left, as it describes the person's own act.

**Consequence.** None beyond the wording.
