---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV18
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/commands.test.ts
  - packages/cli/test/help-main.txt
  - packages/cli/test/tui/reach.test.ts
  - docs/design/tui-video.svg
supersedes: none
---

**What.** A new CLI command touches more than the card's file list: the help snapshot literal in `commands.test.ts`, `help-main.txt` (hand-edited where a main command's section changes, as card GV3 did for `--projection`), the registry test's lists, the parity test's exemptions, a TUI path for a command off Home (`reach.test.ts`, `keys.test.ts`), the palette and log verify frames (`vitest -u`), `make tui-video`, the noninterference list of refused tools, the CLI tools' description budget, and `TABLES_NOT_PERSON_KEYED` and `ENGRAM_RULES` for a table or a rule id.

**Why.** Each guards one surface against drift.

**Result.** All updated in the card's commit; only the palette, log verify frames and two lines of the video moved.

**Consequence.** The builder brief could list these for a card that adds a command.
