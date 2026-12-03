---
date: 2026-12-03
author: claude-agent
type: change
card: E9.17
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - docs/dogfood.md
supersedes: none
---

**What.** The procedure's time-bound note now goes into the member's person scope with `--valid-to`, and the step says it is the one that exercises the validity rule (review E917-3).

**Why.** A team item with an end stays a candidate for the two weeks, filtered as not active whatever its window, so `read_validity` was never exercised.

**Result.** Checked on a scratch server: a person note with `--valid-to` 25 seconds ahead read "1 item returned, 0 filtered", then after its end "0 items returned, 1 filtered (1 outside the validity window ...)".

**Consequence.** The members' reads now meet the rule the report checks.
