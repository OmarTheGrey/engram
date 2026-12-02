---
date: 2026-12-02
author: claude-agent
type: change
card: OKP
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/0051-crypto-shredded-erasure.md
  - docs/tasks/backlog.md
supersedes: none
---

**What.** Merged main at `25616421` (cards ERASE-RES and E9.14) into the branch, keeping every amendment of ADR 0051 in date order (E9.13's, E9.14's, ERASE-RES's, then this card's) and naming each by its card and heading, never as the amendment above.

**Why.** The coordinator's instruction after ERASE-RES merged.

**Result.** Five files conflicted (the ADR, the architecture page, the backlog, the registry and keys tests' command lists); the lists keep both cards' commands. This card's amendment now notes that item 8 of E9.13's and item 5 of ERASE-RES's (no surface supplies a provider) no longer hold.

**Consequence.** The wiring below follows.
