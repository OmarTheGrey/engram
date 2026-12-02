---
date: 2026-12-01
author: claude-agent
type: change
card: ADRC
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/README.md
  - docs/decisions/consistency.md
supersedes: none
---

**What.** The ADR index's prose and four row titles were corrected.

**Why.** The prose said ADR 0018's amendment still awaited the lead (accepted on 2026-11-20, item 37) and ADR 0034's cap was not yet built (built by card E2.21); rows 0011, 0033, 0036 and 0044 carried titles their files do not.

**Result.** Every row's first status word still matches its file (`scripts/test/tasks-and-decisions.test.ts`); the 0022 row now names its proposed amendment and the 0011 row ADR 0050's partial supersession.

**Consequence.** The index points to `docs/decisions/consistency.md` for the matrix and the pending amendments.
