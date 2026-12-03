---
date: 2026-12-03
author: claude-agent
type: decision
card: E1.6c
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tui/screens/data.ts
  - packages/cli/test/tui/__frames__/surface-log-verify-80x24-default.txt
supersedes: none
---

**What.** The TUI's Verify the log screen says the rule in its status words only ("intact, but no signed checkpoint from outside covers it"); its closing paragraph is unchanged.

**Why.** A sentence added to the paragraph wrapped to one more line at 80x24 and scrolled the Held checkpoints field off the screen, the field the rule now makes matter most. The status line fits at 80 columns and the core's note prints the full reason in the result.

**Result.** Eight frame goldens change in their status line alone; the attestation frames do not change.

**Consequence.** None for the CLI; the TUI and the CLI print the same note.
