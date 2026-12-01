---
date: 2026-12-01
author: claude-agent
type: finding
card: ADRC
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/core/src/policy/evaluate.ts
  - docs/decisions/0005-bi-temporal-validity.md
supersedes: none
---

**What.** A read returns a superseded version beside its successor while the older one's window is open.

**Why.** ADR 0005 says reads default to the latest valid version; the read path filters by validity window only, never by lineage, and card L6 closes an older version only when a person accepts.

**Result.** By reading: no supersession filter in `read.ts` or `evaluateRead`.

**Consequence.** Question 4 for the lead; a code change would move the registered conditions, so none before the pilots.
