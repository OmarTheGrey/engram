---
date: 2026-12-13
author: claude-orchestrator
type: finding
card: GV1
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/design/screens/palette.ansi
  - docs/design/screens/line.ansi
  - docs/design/tui-video.svg
supersedes: none
---

**What.** `make tui-screens` on the branch rewrote six screens. Two are this card's: the palette and line mode list `engram guard`. Four were already stale on `post-dogfood` before it: the profile and twin screens (the notice and hold buttons of cards TW62 and TW18), serve, and doctor (which prints the local model's path, so differs on every machine and worktree). Only the palette and line-mode screens are committed; `make tui-video` rewrote the recording, whose palette frame lists the guard.

**Why.** Recorded so the stale four are refreshed on purpose, not swept into an unrelated card. No test pins them: `screens.test.ts` checks three other screens byte for byte.

**Result.** The palette frames, the video and the two screens follow the registry.

**Consequence.** A docs pass after the round can regenerate the four.
