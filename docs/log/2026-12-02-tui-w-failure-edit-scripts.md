---
date: 2026-12-02
author: claude-agent
type: failure
card: TUI-W
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/tui/flows.test.ts
  - packages/cli/test/tui/parity.test.ts
  - packages/cli/src/registry.ts
supersedes: none
---

**What.** Three edit mistakes, each caught before commit: a heredoc holding backquotes broke the shell; a Python edit wrote a literal carriage return into two tests (a parse error); a first pass removing the `card` markers matched ten flag-level ones too.

**Why.** Shell quoting, an escape lost through two layers, and a regex keyed on indentation alone.

**Result.** Edits moved to script files; the CR replaced by its escape; the registry restored and the removal limited to the command entries (14).

**Consequence.** None in the code; the diff was read before each commit.
