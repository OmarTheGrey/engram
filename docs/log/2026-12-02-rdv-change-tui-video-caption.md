---
date: 2026-12-02
author: claude-agent
type: change
card: RDV
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/scripts/tui-video.ts
  - docs/design/tui-video.svg
  - packages/cli/test/tui/video.test.ts
  - make tui-video
supersedes: docs/log/2026-12-02-rdv-change-tui-video.md
---

**What.** `make tui-video` records the real TUI as `docs/design/tui-video.svg`, and `packages/cli/test/tui/video.test.ts` checks it. Frame 1's caption now reads "Home: the commands in six groups, each with its key; the palette reaches the rest" (the review's m13).

**Why.** Home does not hold every command; policy test, policy diff, review approve and reject and others are reached from the palette.

**Result.** 34 frames, 41.59 s, 166,493 bytes. Two runs in a row gave sha256 `48cdb881cbcf623832a6c4151505229140096492d7b885c9554ca2c064a71bf3` both times. The test makes the recording again and compares it byte for byte. `tui-screens.ts` exports its session driver (`openSession`), and its screens test is unchanged.

**Consequence.** A TUI change that moves a recorded frame fails the cli suite until `make tui-video` is rerun.
