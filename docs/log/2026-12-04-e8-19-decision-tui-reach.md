---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.19
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tui/screens/setup.ts
  - packages/cli/test/tui/reach.test.ts
supersedes: none
---

**What.** `mcp install` is registered with `home: false` and reached from the MCP screen's new button, Install into a harness, which opens its generated form with the screen's actor and members; a dedicated install screen is a backlog row.

**Why.** Home is full at 25 commands, and card TUI-W's reach test requires a screen path for every command Home leaves out; the card puts the TUI out of scope beyond that.

**Result.** The reach test drives `m` then the button; the MCP screen's eight frames and the palette's four were updated on purpose, and `make tui-video` remade `docs/design/tui-video.svg`, whose palette frame lists the command.

**Consequence.** Backlog row "An install screen in the TUI".
