---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV51
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/log/segment.ts
  - packages/core/src/log/chain.ts
  - docs/decisions/0051-crypto-shredded-erasure.md
supersedes: none
---

**What.** The segment file's label layout changes without a compatibility path or a new file format version: one sealed entry, `_sealed_label`, replaces the two sealed parts card GV18 wrote, and a file of the old layout now fails verification on its plain-named parts.

**Why.** No released file has the old layout: card GV18 merged the same day, no registered run or results file holds a segment, and segments are written only by an operator under shred. ADR 0051 accepts length leakage for free text, not for a four-value enum, and card GV9's `sealForStore` already hides the label inside the content envelope; padding to 128 bytes covers the longest label the schema allows (105 bytes). A key outside MemoryItem's fields, left out of the skeleton, keeps every chained leaf as it was, so no chain version moves.

**Result.** One layout, one width.

**Consequence.** A later field of the label must fit the width or raise it.
