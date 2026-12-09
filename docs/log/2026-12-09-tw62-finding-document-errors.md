---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW62
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0060-mcp-agent-profile.md
  - docs/decisions/0069-withhold-and-pause.md
  - docs/decisions/consistency.md
supersedes: none
---

**What.** Review finding 6: document errors. Consistency row I7 named the wrong successor row; ADR 0060's budget bullet and row S23 gave the pre-review 2,796 as the twin toolset's figure; ADR 0060 decision 10's amendment and ADR 0069's Consequences quoted two instruction lines that were folded into one.

**Why.** The ADRs are the record of what was decided.

**Result.** I7 points to I16. Measured after the fix pass: the twin toolset's descriptions take 2,812 characters of card TW17's 2,850, `twin_notices` 120, the rest of the profile 6,774 of 6,800, the longest description 290; the budget is not raised. Both ADRs now quote the single line "Act as the user (confirm, lift, answer, a key) only when they ask; tell them: twin_notices lists each act."

**Consequence.** None beyond the documents.
