---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW19
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0070-the-voice-profile.md
supersedes: none
---

**What.** Card TW19's new ADR, written as XXXX while round 3's cards were built side by side, is numbered 0070 at merge. Every XXXX in the files the card changed became 0070, and the file was renamed.

**Why.** 0070 was the next free number on `post-dogfood`. TW19 is the first of round 3's cards with a new ADR to merge, so TW62's ADR takes 0071 when it merges.

**Result.** No XXXX is left in the card's files. `make api`, `make skill`, `make api-check` and `make lint-docs` were run after the rename.

**Consequence.** Any reference to "ADR XXXX" outside TW19's files means TW62's record until that card merges.
