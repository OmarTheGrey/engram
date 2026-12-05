---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW7
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/tui/keys.test.ts
  - packages/cli/src/registry.ts
supersedes: none
---

**What.** The terminal interface's key test pressed down thirty times in the help overlay and expected `write options:` on screen; with write's two new flags and four new help lines it failed.

**Why.** The test counted lines of content other cards change.

**Result.** It now presses down until the heading shows, at most sixty times, and asserts it was seen. The help reference `packages/cli/test/help-main.txt` and the help snapshot in `commands.test.ts` were edited for write's new lines, as card TW6 did: the script that wrote the reference reads a `run.ts` literal that no longer exists.

**Consequence.** A later card that lengthens a command's help does not break the key test.
