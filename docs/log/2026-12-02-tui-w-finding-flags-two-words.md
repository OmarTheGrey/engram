---
date: 2026-12-02
author: claude-agent
type: finding
card: TUI-W
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tui/app.ts
  - packages/cli/src/tui/line.ts
  - packages/cli/test/tui/asks-destructive.test.ts
supersedes: none
---

**What.** The full-screen app's `flagsOf` parsed every command line from its second word, so a two-word command whose handler takes no positionals (`audit export`, `log checkpoint`, `audit verify`) failed to parse and its flags came back empty; line mode already sliced the name's words.

**Why.** Found when a confirmation read `--out` by name: `flagsOf(audit export, [audit, export, --out, report.json])` gave `{}`.

**Result.** Fixed to parse as line mode does. Before, `act` fell back to the form's values, so the command's `writes` was right, but the confirmation saw no flags; the old file case read `--out` by its place on the line and hid it.

**Consequence.** A confirmation may now read any flag by name for every command.
