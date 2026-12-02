---
date: 2026-12-02
author: claude-agent
type: decision
card: E9.14
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/erase.ts
supersedes: none
---

**What.** Settled, for E9.14-2: the receipt's folder is checked by creating and removing a temporary file there before erasing, and the receipt is written to a temporary sibling renamed into place.

**Why.** An open file held through the offboarding would lock it on Windows; a placeholder at the target would leave an empty receipt after a crash.

**Result.** A failure after the check (a full disk) can still lose the receipt; the window is the time of one write, and the offboarding's events stay in the log for a later receipt (backlog).

**Consequence.** Nothing.
