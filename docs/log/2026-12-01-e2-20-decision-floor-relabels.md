---
date: 2026-12-01
author: claude-agent
type: decision
card: E2.20
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/policy/diff.ts
  - packages/core/test/property/ceiling.test.ts
supersedes: none
---

**What.** Turning `trust.unattested_floor` on is a widening when the candidate admits `external` at some level where the ceiling refuses another kind a caller could claim; turning it off where the ceiling has it on is always one.

**Why.** The floor is a relabelling, not a filter. Over a ceiling that admits external and refuses user in person scope, an unattested write claiming user is refused by the ceiling but floored to external and admitted by the candidate. Calling every "on" a narrowing would be unsound.

**Result.** The ceiling property's dimension "trust.unattested_floor turned on" draws exactly that case. Removing the rule makes it fail, the one mutant the random-direction dimension alone did not kill. Medium-trust against medium is not flagged here, since medium admits every kind but external in person scope.

**Consequence.** No registered preset sets the floor, so no registered policy is affected.
