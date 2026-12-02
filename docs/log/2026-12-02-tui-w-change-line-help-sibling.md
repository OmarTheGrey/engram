---
date: 2026-12-02
author: claude-agent
type: change
card: TUI-W
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tui/line.ts
  - packages/cli/test/tui/line.test.ts
supersedes: none
---

**What.** Line mode's `help <command>` prints, for a subcommand whose own help section is empty, the section of the entry with the same first word: `help operator-key rotate` prints the operator-key options, `help key revoke` the key options.

**Why.** Checking that OKP's `ENGRAM_OPERATOR_KEY` shows in the TUI: the registry's `env` field is not drawn anywhere in the TUI, so the variable shows through each command's help text. `help verify-receipt` named it; `help operator-key rotate` printed only its summary, since HELP prints rotate's options under create's section.

**Result.** A line mode test checks both help texts name `$ENGRAM_OPERATOR_KEY`; it failed on rotate before the change.

**Consequence.** Six subcommands with an empty section (key list, key revoke, review approve and reject among them) now print their options in line mode.
