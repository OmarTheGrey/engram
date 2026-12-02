---
date: 2026-12-02
author: claude-agent
type: decision
card: TUI-W
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tui/asks.ts
  - docs/tasks/TUI-W.md
supersedes: none
---

**What.** The confirmation for card OKP's `operator-key rotate` is written now in `asks.ts`, keyed by the command's name: it names the log, the new key file and the old key retired for good, and takes the new key file (`--out` or `--to`) typed. `operator-key create`'s file confirmation names the new operator key.

**Why.** OKP is on branch a3-okp, not merged; its rotate is registered with `writes` state, which would ask with the generic words and nothing typed. Copying OKP's entry here is out of bounds, so the words are tested on a stand-in entry with the same name.

**Result.** Inert on main until OKP merges. `reach.test.ts` already holds the doctor screen's two paths, skipped while the entries are absent.

**Consequence.** The card's step 7: after OKP merges, verify both rows run and the words show.
