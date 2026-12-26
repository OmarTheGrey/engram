---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV32b
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/tui/__frames__/palette-120x40-ascii.txt
  - packages/cli/test/help-main.txt
  - docs/design/tui-video.svg
supersedes: none
---

**What.** `vitest run -u <path>` took the path as the flag's value, so vitest ran the whole repository in update mode until it was stopped. A wrong snapshot could have been accepted anywhere.

**Why.** `-u` takes an optional value; the file filter must come before it, or the flag be written `--update=all`.

**Result.** Every changed snapshot, golden and expected file was compared with 12bc04320: 32 terminal frames (a fifth button on the policy screen, one more flag on the `mcp` and `serve` forms, the palette's title column two wider for the longest title), `help-main.txt` and the help text in `commands.test.ts`. Each is this card's own change; nothing under `fixtures/` or `research/` moved, and nothing was restored.

**Consequence.** The recording `tui-video.svg` was made again by its own script, for the palette's new entry.
