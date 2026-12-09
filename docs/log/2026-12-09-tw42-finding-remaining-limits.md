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
  - docs/decisions/0046-replay-validation-source.md
supersedes: none
---

**What.** What folding does not reach, on a twelve-word note: a paraphrase scores 0 and a reversal 0; a reordering keeps only the trigrams inside its pieces (0.8 at the midpoint); a fragment below the threshold passes by design (half the note is 0.5); a note split across numbered steps loses the trigrams the step numbers break (0.8); an item of two words, such as a name, is never compared. Structured facts against prose scored 0.25 in the review, since trigrams spanned the facet and key; per-leaf trigrams make a fact whose value the prose holds score 1, but a value under three words is still shingled with its labels.

**Why.** The measure is lexical.

**Result.** Each figure is a row of the fix pass's table.

**Consequence.** The check is a lexical floor, off by default; ADR 0046's amendment says so, and the threshold is in every reason.
