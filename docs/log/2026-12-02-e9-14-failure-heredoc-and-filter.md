---
date: 2026-12-02
author: claude-agent
type: failure
card: E9.14
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - research/configs/claims.json
supersedes: none
---

**What.** A config edit passed through a Bash heredoc broke on its quotes again, and one mutant's test filter held a `(` that vitest read as a regex group, so no test ran.

**Why.** Tool habits.

**Result.** The edit ran from a script file; the filter was fixed and that mutant rerun alone (killed).

**Consequence.** Script files for edits; plain words in filters.
