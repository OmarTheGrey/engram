---
date: 2026-12-02
author: claude-agent
type: finding
card: TUI-W
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tui/overlays.ts
  - packages/cli/test/tui/__frames__/confirm-remove-80x24-default.txt
supersedes: none
---

**What.** The typed confirmation's hint reads "enter removes once the id is typed" whatever the word is: a person for erase, a holder for a grant's removal, a file for the operator key's rotation.

**Why.** `ConfirmOverlay` writes "the id" for every typed word.

**Result.** The prompt line above it names the word exactly ("Type person:sam to go on"), so nothing is ambiguous; only the hint's noun is off.

**Consequence.** A later pass may say "once it is typed"; it moves the key revoke and erase frames and flow tests, so it was left out of this card.
