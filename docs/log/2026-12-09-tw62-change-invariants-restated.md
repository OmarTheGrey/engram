---
date: 2026-12-09
author: claude-orchestrator
type: change
card: TW62
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/delegation.test.ts
  - packages/core/test/property/content-kind.test.ts
  - packages/core/src/oracle.ts
  - AGENTS.md
  - "make test-invariants"
supersedes: none
---

**What.** Invariant 11 said an agent never lifts, shortens or hides an opt-out, never appends a confirmation, never lifts or changes a withhold, and is refused every answer, grant or decline. It now says an agent never shortens or hides an opt-out nor changes a withhold, and lifts, marks seen, confirms, releases, resumes, answers, declines, or goes beyond its 30-day bound only accountably: each allowed event ends with the clause naming the person and a plan (the oracle's `agentActProblem`), is attested delegated, the plan names the subject as it stood, and the act is a notice. The key tool still refuses import keys without `as_person`. TW61's property is unchanged.

**Why.** The lead's words of 2026-12-09 opened the acts; these statements back thesis claims.

**Result.** SQLite: 19 delegation tests pass; accountable agent acts per generator 126, 279, 51, 106.

**Consequence.** Claims citing invariant 11 read accountability, not prevention.
