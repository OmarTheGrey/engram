---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: GV46
chapter: discussion
pillar: govern
hypothesis: none
evidence:
  - packages/bench/src/rls/policy.ts
  - packages/core/src/policy/evaluate.ts
  - research/results/gv-rls-baseline.json
supersedes: none
---

**What.** The plane cannot grant an item to a team, a role or everyone: `grantMatches` compares a grant with the asker's id or a prefix of it.

**Why.** The benchmark's standing grants name groups, so the load turns each into one grant per person.

**Result.** The 1,361 grants the benchmark states on this split are 1,688 once repeated on second wordings, and 60,197 in the plane. Someone who joins the group later is not covered. The exploratory full policy (not registered) resolves the group at the read, and covers them. The expressiveness table says so.

**Consequence.** A grant whose holder is a scope, matched against memberships, is a card worth writing: row-level security states this rule and the plane does not.
