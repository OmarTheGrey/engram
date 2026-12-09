---
date: 2026-12-06
author: claude-agent
type: finding
card: TW47
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - docs/tasks/TW47.md
  - packages/core/src/policy/identifiers.ts
supersedes: none
---

**What.** No Egyptian national identifier pack was added: the card did not read the number's format or check digit from a primary source.

**Why.** Step 5 of the card asks for a primary source before a pack is added, or a record that it was not. The packs read (Doppelganger at 681ab52c) have none. The number's fourteen digits are commonly described as a century digit, a birth date, a governorate code, a serial and a final check digit, but the descriptions found are secondary, and none states the check digit's algorithm from the Civil Status Organization.

**Result.** Without a validator the pack would be format only, which the pack rule refuses (`2026-12-06-tw47-decision-pack-tiers.md`).

**Consequence.** An `eg` pack waits for a primary source for the check digit; until then an Egyptian number in a twin's text is not held by any pack.
