---
date: 2026-12-01
author: claude-agent
type: milestone
card: ADRC
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/consistency.md
  - docs/tasks/ADRC.md
supersedes: none
---

**What.** Card ADRC checked every pair of ADRs that speak to the same subject, and each ADR's decisive line against the code.

**Why.** The lead allowed new ADRs as needed, none contradicting another; nobody had read the set whole since 2026-11-21.

**Result.** 134 pairs: 56 agree, 57 refine (49 stated, 8 plain), 21 contradict. Twenty contradictions were resolved by 17 amendments in 12 ADR files; one (the kit's source) is the lead's. 17 code findings, each with a backlog row; four questions for the lead (`docs/decisions/consistency.md`).

**Consequence.** The set holds together once the amendments and question 1's pending amendments are accepted.
