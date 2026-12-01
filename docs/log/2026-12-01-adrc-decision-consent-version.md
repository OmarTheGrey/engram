---
date: 2026-12-01
author: claude-agent
type: decision
card: ADRC
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0053-approval-queue-as-a-projection.md
  - docs/decisions/0052-consent-declaration-and-topic-matching.md
  - packages/core/src/policy/consent.ts
  - docs/decisions/consistency.md
supersedes: none
---

**What.** ADR 0053 gains an amendment (AM2) naming ADR 0052 decision 1, which says a consent refusal records the policy's version, and says ADR 0053 decision 11 holds: events record no policy version.

**Why.** Pair Q3: the two contradict, and the code records only the policy's id and the opt-out's index (`consent.opt_outs[<index>] of policy <id>`).

**Result.** The rest of ADR 0052's decision 1 stands. Recording a version would change every reason or the schema (rule 5); not decided here.

**Consequence.** The text now says what the log holds.
