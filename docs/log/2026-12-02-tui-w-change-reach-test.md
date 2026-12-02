---
date: 2026-12-02
author: claude-agent
type: change
card: TUI-W
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/tui/reach.test.ts
  - ENGRAM_OFFLINE=1 pnpm exec vitest run packages/cli/test/tui/reach.test.ts
supersedes: none
---

**What.** A parity test drives the TUI to every offered command: the palette by each title, Home's final set by row and letter, and, for each command Home leaves out, the path from a screen, a key or a button.

**Why.** Commands of absorb plan 2 and the closing round were registered with `home: false`, each wired by its own card and listed by hand in `keys.test.ts`; nothing failed when a later command was reachable only by typing its name.

**Result.** 19 tests pass and 2 are skipped (card OKP's two commands, absent from the registry). Before the Home change, 8 failed for the right reasons. Mutants killed: the export screen's erase button renamed, and a `home: false` entry with no path.

**Consequence.** A command added with `home: false` and no path fails the test until a screen reaches it.
