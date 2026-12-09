---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW42
chapter: design
pillar: distill
hypothesis: none
evidence:
  - packages/core/src/distill/person-content.ts
supersedes: none
---

**What.** The fix pass folds each leaf with NFKC, a map of common Cyrillic and Greek look-alikes to Latin (small capitals such as Cyrillic в and н left out), lower case, nonspacing marks dropped and format and default-ignorable characters dropped. Punctuation and symbols (P and S) are read two ways, as a break and as nothing, and the better reading counts, since "Dana-Reyes" needs the first and "re-funds" the second. Trigrams are taken per leaf, with a fallback across leaves when no leaf has three words.

**Why.** Each closes a laundering the review measured; two readings cost one more pass and miss neither hyphen style.

**Result.** The laundering table's folded rows score 1 (unit test).

**Consequence.** Greek or Cyrillic text is mapped alike on both sides, so it still matches itself; dropping marks equates accented and bare letters, which only makes the check hold more.
