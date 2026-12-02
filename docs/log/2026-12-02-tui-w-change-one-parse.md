---
date: 2026-12-02
author: claude-agent
type: change
card: TUI-W
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tui/asks.ts
  - packages/cli/src/tui/overlays.ts
  - packages/cli/test/tui/reach.test.ts
supersedes: none
---

**What.** One helper, `parseLine` in `asks.ts`, parses a command line as run does (from after the whole name when the handler takes no positionals), and the full screen's `flagsOf`, line mode's `flagsOf`, the palette's `openLine` ("Open as typed" and "Run again") and the confirmations' `positionalsOf` all call it.

**Why.** Review finding TUI-W-2: the card fixed only the full screen's `flagsOf` (`docs/log/2026-12-02-tui-w-finding-flags-two-words.md`); `openLine` still threw "Unexpected argument" for policy diff, log verify, log checkpoint and the audit commands, so the palette offered "Open as typed engram log checkpoint" and could not open it.

**Result.** Two new tests: every offered command opens from a typed line, and log checkpoint and audit verify typed in the palette open their forms filled from their flags. Both failed before the change (policy diff threw first).

**Consequence.** A later two-word command is covered by the first test.
