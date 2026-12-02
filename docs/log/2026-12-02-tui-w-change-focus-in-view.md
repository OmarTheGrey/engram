---
date: 2026-12-02
author: claude-agent
type: change
card: TUI-W
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tui/screens/surface.ts
  - packages/cli/test/tui/frames-surfaces.test.ts
  - packages/cli/test/tui/__frames__/surface-log-verify-attestation-80x24-default.txt
supersedes: none
---

**What.** A surface screen that scrolls a new result into view no longer scrolls past its focused control; each surface frame now asserts that an inverse (focused) cell is in view.

**Why.** Review finding TUI-W-1: the new Checkpoint the log button pushed the log verify screen's buttons to three lines, and after a broken verify at 80x24 the focused Verify button scrolled off screen. The same fault already hid the focus in the doctor, harness memory, audit verify and verify-receipt frames at 80x24.

**Result.** 20 goldens moved, all at 80x24 in four themes (log-verify-attestation, doctor, discover, audit-verify, verify-receipt), each now with its focused button in view. With the fix taken out, the new assertion fails on log-verify-attestation.

**Consequence.** A result shows a few rows lower at 80x24; the focus is always visible.
