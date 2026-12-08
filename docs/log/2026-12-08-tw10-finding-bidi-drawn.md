---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW10
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/tui/layout.ts
supersedes: none
---

**What.** The terminal interface's `clean` (`layout.ts`) removes control characters and terminal sequences but keeps bidirectional controls such as U+202E, so a value holding one draws reversed on any screen.

**Why.** `clean` keeps every printable code point; bidirectional overrides are printable.

**Result.** Seen by the review on this screen; it is the shared helper's behaviour, unchanged here.

**Consequence.** Belongs to the cards that own the TUI's drawing helpers.
