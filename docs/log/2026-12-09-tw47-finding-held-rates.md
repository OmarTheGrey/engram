---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW47
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/policy/identifiers.test.ts
supersedes: none
---

**What.** How often the packs hold an ordinary number. The review measured random 12-digit runs held 10.2% of the time and `ddd-ddd-ddd` runs 7.7%.

**Why.** One check digit passes about one random run in ten.

**Result.** Over 100,000 runs from a seeded generator, the packs' rows alone, on this branch: 12 plain digits 7.93% (first digit 2 to 9, then Verhoeff); 4-4-4 spaced 7.93%; `ddd-ddd-ddd` 7.72%; nine plain digits 7.68% (new); eleven plain digits and `ddd ddd ddd dd` 1.15% (the CPF's two check digits, new); ten plain digits 0%. A test pins bands over 10,000 runs. The review's 10.2% was not reproduced here: a run whose first digit is already 2 to 9 passes Verhoeff about one time in ten, so the figure depends on how the runs were drawn.

**Consequence.** Under `pii: block` such a number is held as a candidate, never denied; the packs stay opt-in.
