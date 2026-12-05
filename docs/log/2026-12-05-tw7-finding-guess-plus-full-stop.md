---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW7
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/slots.ts
  - packages/core/test/unit/twin/slots-review.test.ts
  - docs/decisions/0063-the-employee-twin.md
supersedes: none
---

**What.** The review found that a guess plus a full stop became the person's confirmed, grantable fact, with no trace that the text was a guess.

**Why.** The keyed write compared values by their strict hash, so "No meetings before ten." differed from the guess "no meetings before ten" and was a correction, ending the guess with no lineage link.

**Result.** The person's value is now compared with an open guess ignoring case, spacing and punctuation (`looseText`): such a value is unchanged, nothing is relabelled, and the message says confirming a guess as it stands is card TW8's act. A value in other words records the guess it corrected in its provenance ref (`#corrects=`), shown in the profile entry, the inspector and terminal screens and the export's reason.

**Consequence.** ADR 0063's amendment says decision 5 is widened, not unchanged.
