---
date: 2026-12-01
author: claude-agent
type: decision
card: OKP
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tui/screens/machine.ts
supersedes: none
---

**What.** The TUI reaches both commands from the doctor screen's buttons, beside Run doctor.

**Why.** Home is full at 120x40; doctor is where the operator key is reported, in the same group.

**Result.** The doctor frames at 120x40 change by that one button row (4 goldens updated after reading the diff).

**Consequence.** Card TUI-W may move them.
