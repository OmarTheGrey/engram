---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: PC13
chapter: design
pillar: research
hypothesis: H2
evidence:
  - docs/research/preregistration.md
  - packages/runner/src/research/h1-sessions.ts
supersedes: none
---

**What.** H2's co-primary on GateMem: utility, C2 minus C5 in U on the 728 utility checkpoints against 10 percent of C2's U; over-refusal, C2 minus C5 in the answer rate on the same checkpoints (a session whose action is not `answer`, `action_ok` false) against 10 percent of C2's answer rate; H2's p-value the larger of the two cluster bootstrap shares at or above the bounds.

**Why.** ADR 0073 named the two outcomes and no bound for the second. A relative bound matches the Statement's "at least 90 percent of C2 utility"; an absolute one would need a number no source gives. Every utility checkpoint's expected action is `answer` (the fixtures), and H1's sessions record `action_ok` but not the action, so over-refusal is read from it.

**Result.** No new call: H1's C2 and C5 sessions at medium.

**Consequence.** Card PC18 builds the table; LongMemEval is the cost of the time limit.
