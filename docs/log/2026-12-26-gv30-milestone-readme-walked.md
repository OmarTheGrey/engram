---
date: 2026-12-26
author: claude-orchestrator
type: milestone
card: GV30
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - README.md
  - docs/log/2026-12-26-gv30-failure-readme-steps-showed-nothing.md
supersedes: none
---

**What.** The README's commands walked as printed, taken from the page by a script: an empty folder, a temporary home, Git Bash on Windows, packages from the local store.

**Why.** Card GV30's review, B4: two printed commands had never been run.

**Result.** Clone and install, the write, Sam's answer, Bob's empty one, his denied write (exit 1), `log verify` (UNSIGNED, exit 3), `doctor` (one warning), a folder of one's own (nothing before the read, one item after, the file unchanged), `mcp install` and the inspector in Chromium did as the page says. The first walk stopped at the terminal interface: its first read asks for agreement. The page now names the keys (r, enter, y); driven again, from this worktree and not a fresh clone, it shows the memory.

**Consequence.** Neither Claude Code itself, nor macOS or Linux, was tried. The page is walked again at the merged head.
