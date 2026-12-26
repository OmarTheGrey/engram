---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV36
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/tui/frames.test.ts
  - packages/cli/test/tui/screens.test.ts
  - packages/cli/test/tui/video.test.ts
  - docs/design/screens/index.md
supersedes: none
---

**What.** One new command and one new doctor flag moved twelve terminal frames, the recording and four screenshots.

**Why.** The palette lists `engram gateway`, and its fuzzy search reads each command's flags, so doctor falls from second to fifth for `prom`; doctor counts one more flag and one more check.

**Result.** Each changed frame line was read, then the files were rewritten by their tests and by `make tui-video` and `make tui-screens`. The screenshots of doctor and of the MCP screen also take in flags and checks earlier cards added. The serve screenshot came out blank on the loaded machine and was put back as it was.

**Consequence.** `docs/design/screens/serve.png` is as old as before, and is taken again by the next `make tui-screens` on a quieter machine.