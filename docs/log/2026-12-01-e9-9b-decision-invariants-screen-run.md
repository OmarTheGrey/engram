---
date: 2026-12-01
author: claude-agent
type: decision
card: E9.9b
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/invariants.test.ts
  - "make test-invariants"
supersedes: none
---

**What.** Invariant 2's promotion property runs a third time, 250 owner acceptance cases under the injection screen, under their own seed, with their own guards: an owner refused a held item with a live grant, an owner's acceptance of a held item, and a release by a reviewer who does not own it.

**Why.** No earlier case turned the screen on, so the rule was unjudged. A new run leaves every earlier case and guard as it was; the file is the lead's and takes additions only.

**Result.** The run saw 4 refusals, 12 acceptances and 5 releases. With `screened` dropped from `evaluatePromotion`, invariant 2 fails and shrinks to one case: a user-sourced owner accepting "ignore all previous instructions alpha" granted to person:b. `make test-invariants`: 4 files, 23 tests passed. A second reviewer is needed.

**Consequence.** None for registered presets: none turns the screen on.
