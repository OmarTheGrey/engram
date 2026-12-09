---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW15
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/tag/src/tag.ts
  - packages/tag/src/twin.ts
supersedes: none
---

**What.** The memory tag escapes an item's content with `escapeMarkup` alone, so a lookalike opener in content (`\uff1cengram:item>`, fullwidth less-than) reaches the model inside `<engram:item>` as written; only text outside the tag goes through `neutraliseTags`.

**Why.** The card asked the twin's evidence block to escape content "and defuse tag openers as tagRead does"; reading tagRead showed it escapes but does not defuse lookalikes.

**Result.** The twin block escapes as the tag does and then defuses with `neutraliseEntities` (lookalikes and character references); the test holds both. The registered C5 tag is left byte for byte as it is, since its cassettes key on it.

**Consequence.** Changing the tag is a change to a registered condition's prompt: a proposal for after registration, not this card's.
