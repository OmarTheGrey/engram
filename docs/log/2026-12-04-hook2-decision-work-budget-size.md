---
date: 2026-12-04
author: claude-agent
type: decision
card: HOOK2
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/no-bypass.ts
  - packages/core/test/unit/no-bypass-hook2.test.ts
supersedes: none
---

**What.** WORK_BUDGET is 800,000 units, MAX_LISTINGS 64, TEXT_BUDGET 8,000,000 characters.

**Why.** Measured on this machine a plain word costs about 2.3 microseconds a unit: 800,000 keeps the worst allowed command near 2 s natively, a thirtieth of a hook's 60 s timeout, and a 1,000-line heredoc uses a small share (146 ms).

**Result.** The near-budget test allows 1,300 words from 32 folders and refuses 4,000.

**Consequence.** If too small, a very long ordinary command is refused; the agent splits it.
