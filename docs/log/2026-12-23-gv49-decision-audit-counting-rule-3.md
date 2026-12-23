---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV49
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/audit/report.ts
  - packages/core/test/unit/audit/report.test.ts
supersedes: none
---

**What.** A viewer's audit report is counted by rule 3: rule 2, with the withholds judged at the issuing time clamped to the head's latest time, and each item a facet withhold kept from the viewer named in `facet_held` by the sha256 of a tag, the log's id and the item's id. Verification reads it only for an item whose content the log no longer holds.

**Why.** GV31's final check: after its person's offboarding, a facet withhold's items cannot be recounted. A list of ids would break the content-free promise; a hash per item names none, yet the log's holder can test each item. Rules 1 and 2 keep their bytes.

**Result.** A rule 3 report verifies after the offboarding, under redaction and shred; a rule 2 report fails at counts naming why; a forged commitment fails the signature.

**Consequence.** The report shows how many facet-held items it covers.
