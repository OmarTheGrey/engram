---
date: 2026-12-03
author: claude-agent
type: failure
card: E9.9c
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/invariants.test.ts
supersedes: none
---

**What.** The new run's first form met its guards thinly: 8 refusals, 3 grants after an unheld acceptance, 13 after a release, 1 removal, over 250 cases.

**Why.** The screen and guard runs' cases keep refusals that have nothing to do with the rule: 60 not-candidate, 56 duplicate, 23 hidden-text and 18 expired, of 250, seen by tallying the promotions' rule ids in a temporary probe.

**Result.** The run's own arbitrary pins the source to an in-place semantic candidate of person:a with no restatement, hidden character or ttl, the promoter user-sourced, and plain text half the time: 181 owner acceptances, 57 reviewer releases, and guards of 42, 50, 17 and 6.

**Consequence.** The earlier runs keep those refusals; only the new run is steered.
