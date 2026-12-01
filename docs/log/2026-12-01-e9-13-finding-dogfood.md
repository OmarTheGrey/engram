---
date: 2026-12-01
author: claude-agent
type: finding
card: E9.13
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/dogfood.ts
supersedes: none
---

**What.** The dogfood report's oracle parses stored bodies without opening them, so on a sealed log it would judge ciphertext.

**Why.** It reads rows with no handle registry (`parseEventRows`).

**Result.** Not changed: shred is off in the twin profile the dogfood uses.

**Consequence.** A dogfood run under shred needs the opener first.
