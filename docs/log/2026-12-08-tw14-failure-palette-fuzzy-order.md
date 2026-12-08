---
date: 2026-12-08
author: claude-orchestrator
type: failure
card: TW14
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/tui/keys.test.ts
  - packages/cli/src/tui/overlays.ts
  - docs/log/2026-12-06-tw11-finding-palette-fuzzy-order.md
supersedes: none
---

**What.** The terminal interface's keys test that finds Promote by typing `--review` failed: `engram twin disclosures` matched the query and pushed Promote to fourteenth place, out of the palette's window of thirteen rows.

**Why.** Card TW11's finding again: the palette searches a command's title, name, flags and summary with pi-tui's subsequence scoring. Here `--item` gave the "i" and "e" and any "w" in the summary ("whom", "own") completed `--review`.

**Result.** The summary was reworded without a "w" ("your record of every read of your items through your grants, and every ask put to your memory"), measured with pi-tui's `fuzzyFilter`; the keys test passes (22 of 22).

**Consequence.** Ranking an exact flag match first, a terminal interface card's work, would end this for good.
