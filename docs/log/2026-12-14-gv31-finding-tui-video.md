---
date: 2026-12-14
author: claude-orchestrator
type: finding
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/design/tui-video.svg
  - packages/cli/test/tui/video.test.ts
  - "make tui-video"
supersedes: none
---

**What.** `packages/cli/test/tui/video.test.ts` failed after `engram doctor` gained `--disclosure`: the recording's palette frame listed its matches in another order (Doctor below Edit a held answer).

**Why.** The palette ranks its matches from each command's registry entry, which the new flag changed; the mechanism was not traced further, the recording being generated and byte-checked.

**Result.** `make tui-video` rewrote `docs/design/tui-video.svg` (2 lines changed, 34 frames, 41.59 seconds); the test passes on the new file. The other TUI tests that timed out in the whole CLI run pass alone.

**Consequence.** A card that adds a flag reruns `make tui-video`.
