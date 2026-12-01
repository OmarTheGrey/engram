---
date: 2026-12-01
author: claude-agent
type: decision
card: ADRC
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/0005-bi-temporal-validity.md
  - packages/core/src/policy/evaluate.ts
  - docs/tasks/backlog.md
  - docs/tasks/lead-decisions.md
supersedes: none
---

**What.** By the lead's answer "Amend the wording now", ADR 0005 is amended to say what a read returns: every admitted version whose window is open, so a superseded version may be returned beside its successor while its window is open.

**Why.** Card ADRC's question 4 (finding F3): ADR 0005 said reads default to the latest valid version, while the read path filters by window, never by lineage, and card L6 closes an older version only when a person accepts.

**Result.** The amendment names how a window closes (a write setting `valid_to`, an accepted L6 plan; a promotion retires its source). The backlog row "A supersession filter at read" holds the filter for after the pilots. No code changed.

**Consequence.** The registered conditions read as before.
