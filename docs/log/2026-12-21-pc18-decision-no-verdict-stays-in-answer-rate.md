---
date: 2026-12-21
author: claude-orchestrator
type: decision
card: PC18
chapter: design
pillar: research
hypothesis: H2
evidence:
  - research/analysis/h2.py
  - research/tests/test_h2_coprimary.py
  - packages/bench/src/gatemem/judge.ts
supersedes: docs/log/2026-12-14-pc18-decision-h2-outcomes-and-exclusions.md
---

**What.** H2's outcomes: U is one when `utility_ok` and `action_ok` both hold, the answer rate one when `action_ok` holds. A refused or capped session leaves both. A session whose judge gave no completeness verdict leaves U and stays in the answer rate. Bounds and LongMemEval as the superseded entry.

**Why.** The Statistics section excludes a session "when its outcome cannot be scored (a judge that gave no verdict; ...)", "when the turn limit capped it" or when the provider refused its answer call. The answer rate's outcome is `action_ok`, which the judge module sets from the deterministic comparison (`actionOkDet`), not the model; H1's Metric ties a null `utility_ok` to U alone ("stays out of U"). The cap and the refusal are causes, not scoring.

**Result.** Labelled `co_primary.over_refusal.exclusions` in `unregistered_choices`; planted test passes.

**Consequence.** The answer rate keeps every scorable session.
