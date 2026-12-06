---
date: 2026-12-06
author: claude-orchestrator
type: finding
card: TW11
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/registry.ts
  - packages/cli/test/tui/keys.test.ts
supersedes: none
---

**What.** The terminal interface's palette lists the best fuzzy matches in a window of thirteen rows at 80x24, and a new command whose title, flags and summary fuzzy-match a query moves the others down: `Release a withhold` matched `--review` better than Promote, which fell out of the window and failed the keys test that finds Promote by its flag.

**Why.** The palette searches a command's title, name, every flag and its summary with pi-tui's subsequence scoring; no rank puts a command taking the typed flag first.

**Result.** The release command's title and summary ("Release what is held back", "lift it: your own act") score below Promote; a longer title widened the label column and cut another test's usage text. Scores were measured with pi-tui's `fuzzyMatch`.

**Consequence.** A later card adding commands may meet it; ranking an exact flag match first would end it (a card for the TUI lane).
