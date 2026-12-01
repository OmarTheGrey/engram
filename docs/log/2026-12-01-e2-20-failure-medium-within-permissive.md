---
date: 2026-12-01
author: claude-agent
type: failure
card: E2.20
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/policy/cases.test.ts
supersedes: none
---

**What.** The nesting test failed: medium was not within permissive, flagged at retention.role/episodic, retention.team/episodic and retention.org/episodic.

**Why.** Permissive has budget rules for episodic items in role, team and org, and medium has none, since medium forbids episodic writes there. The first definition counted any dropped retention rule that carries a budget as a widening.

**Result.** The definition now compares a budget only where the candidate's gate admits the class at the level (docs/log/2026-12-01-e2-20-decision-budget-where-writable.md). The nesting test passes: strict within medium within permissive.

**Consequence.** None beyond the decision entry.
