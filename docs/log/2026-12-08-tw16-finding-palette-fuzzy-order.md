---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW16
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/tui/keys.test.ts
supersedes: none
---

**What.** The palette test typed `--review` and looked for "Promote an item" on screen; it was the fourteenth fuzzy match, visible only because the list held fourteen rows. Card TW16's "Ask a person" scores better, so Promote fell off the list.

**Why.** pi-tui's fuzzy filter matches the flag's letters across any command's search text; card TW11 met the same order (`2026-12-06-tw11-finding-palette-fuzzy-order.md`).

**Result.** The test walks the list down until Promote shows, which keeps what it checks: the palette finds a command by a flag it takes.

**Consequence.** None for users.
