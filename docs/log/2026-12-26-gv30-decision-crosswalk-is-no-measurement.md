---
date: 2026-12-26
author: claude-orchestrator
type: decision
card: GV30
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/tests/test_prereg.py
  - research/configs/crosswalk.json
  - research/results/h1-crosswalk.json
supersedes: none
---

**What.** `test_every_govern_result_the_claims_cite_is_registered_or_proposed` failed on `h1-crosswalk.json` once its rows C56 to C58 existed. The crosswalk is now left out of that rule by name, and a test of its own holds it to measuring nothing: card R4's config with no experiment, and no number but counts of its own rows.

**Why.** The rule takes any config that names a GV card for a Govern measurement. The crosswalk names tests by title, and the titles carry card ids. It has nothing to register, and no card of this round edits the pre-registration. Leaving the ids out of the rows would have passed the rule by hiding what it looks for.

**Result.** Every other cited result is held as before.

**Consequence.** This narrows a check that guards the registration, so the review should look at it first; it is a commit of its own and can be dropped with the three rows.
