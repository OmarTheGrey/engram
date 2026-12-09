---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW42
chapter: limitations
pillar: distill
hypothesis: none
evidence:
  - packages/core/src/distill/person-content.ts
  - packages/core/test/unit/distill/person-content.test.ts
supersedes: none
---

**What.** The reviewer laundered an item into a procedure and measured its containment: verbatim 0.9, lower-cased 0.5, upper-cased 0, commas 0, hyphenated 0, zero-width spaces 0, Cyrillic look-alikes 0.1, reordered 0.1, paraphrased 0, fullwidth 0.5, split across steps 0.8 to 1, half 0.5; two-word items were never compared.

**Why.** The strict form kept case, width and punctuation.

**Result.** On a twelve-word note, before and after the fix pass's folding: verbatim 1 and 1; lower-cased 0.4 and 1; upper-cased, commas, hyphenated, zero-width spaces, Cyrillic and fullwidth each 0 and 1; reordered at the midpoint 0.8 and 0.8; reversed 0 and 0; paraphrased 0 and 0; split across two numbered steps 0.6 and 0.8; half 0.5 and 0.5; a two-word item null and null; a twin fact against prose holding its value 0.71 and 1.

**Consequence.** Case, width, look-alikes, accents, invisible characters and punctuation no longer evade the check.
