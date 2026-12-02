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
  - packages/cli/test/tui/asks-destructive.test.ts
supersedes: none
---

**What.** Hook install's confirmation reads the harness from its positional, parsed as run parses it, not from `argv[2]`.

**Why.** Review finding TUI-W-3: `hook install --project . codex` (or `--user codex`) named Claude Code's settings file in the dialog while run installed Codex's hook, through line mode or a line typed in the palette.

**Result.** A test runs both orders and checks the dialog names `.codex/hooks.json`, and `claude-code` names `.claude/settings.json`. With `argv[2]` restored the test fails.

**Consequence.** No confirmation in `asks.ts` reads a word by its place on the line any more.
