---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW17
chapter: related-work
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/citations.ts
  - docs/absorbed.md
  - NOTICE
supersedes: none
---

**What.** GBrain's `cite-render.ts` at c880fe22 recovers citations from prose only when the structured list is missing, matches slugs case-insensitively, and only warns where the two disagree; it recovers no partial id or quoted title.

**Why.** The card names it as the source of citation recovery; read at the commit, with its MIT licence.

**Result.** Ported in our own words: the inline scan, case folding, one reading per marker and the two warnings. Recovery of a partial id (eight or more hexadecimal digits) and of a quoted title (a fact's key, then one item's words) on a single match is this card's own, as the card asks; anything ambiguous or unknown is uncited.

**Consequence.** None.
