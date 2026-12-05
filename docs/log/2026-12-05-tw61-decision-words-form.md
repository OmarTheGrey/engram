---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW61
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/content-hash.ts
supersedes: none
---

**What.** The floor compares words in a form of its own, `wordsContentHash`: the merging form with every Unicode punctuation mark (category P) read as a space. Symbols (category S), letters, digits, order and word breaks stay words.

**Why.** Extending the merging form itself would change the retired-content rule, confirmations and the duplicate lint, whose decisions registered results rest on. A separate form changes only what lowers a provenance kind.

**Result.** A trailing period or an added comma keeps the agent's kind; "support" changed to "sales" is new words. "10.5" and "105" read alike, which only keeps the lower kind.

**Consequence.** Three forms now: merging, strict, words, each named for its use in `content-hash.ts`.
