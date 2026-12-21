---
date: 2026-12-14
author: claude-orchestrator
type: measurement
card: GV3
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/results/h1-gate-mutation-audit.json
  - fixtures/mutants/I4-rebuild-skips-first.json
  - research/results/MANIFEST.md
supersedes: none
---

**What.** The gate mutation audit's row, rerun by its script with the rebuild mutant rewritten: 35 of 37 mutants killed, the same two survivors, every verdict as before. One field moved: `I1-scope-membership-ignored` (the read matrix ignoring membership) is now first caught by the by-id read's check, not the plain read's.

**Why.** The indexed reach takes the reader's readable scopes from its memberships, so a `readableScope` that ignores membership no longer widens a plain read's reach; the by-id read still judges its one item by `reachable` and leaks, which the invariant catches.

**Result.** Its MANIFEST hash updated; the register regenerated.

**Consequence.** The indexed reach is narrower than the rule under that mutant, never wider.
