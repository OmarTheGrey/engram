---
date: 2026-12-08
author: claude-orchestrator
type: failure
card: none
chapter: related-work
pillar: research
hypothesis: none
evidence:
  - papers/sok/review/pc-review.md
  - papers/sok/tables/row-audit.json
  - papers/sok/tables/told-audit.json
  - papers/sok/corpus/not-selected-summary.md
supersedes: none
---

**What.** The first draft of the SoK paper did not survive an internal review written as a programme-committee member would: its three headline results overstated what the verified records show.

**Why.** The review was asked to find omitted counter-evidence, overclaims and errors before a real committee does.

**Result.** The verdict was major revision (`papers/sok/review/pc-review.md`). Most "zero" results of code-enforced controls follow from the rule once the experiment supplies correct labels (`papers/sok/tables/row-audit.json`). The claim that enforcement always does at least as well as instruction was contradicted inside one of its own sources (`papers/sok/tables/told-audit.json`). Of 111 in-scope papers left out, five contradicted a finding (`papers/sok/corpus/not-selected-summary.md`). Rows were grouped by hand.

**Consequence.** The paper was revised before the lead saw it; the revision is the change entry of the same date. Selecting sources under a limit hides counter-evidence unless every exclusion carries a reason.
