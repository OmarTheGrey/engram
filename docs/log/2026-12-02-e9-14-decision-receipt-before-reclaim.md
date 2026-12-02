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
supersedes: docs/log/2026-12-02-e9-14-decision-receipt-folder-check.md
---

**What.** Settled, for E914V-1: the receipt is written right after the offboarding and before --reclaim; a reclaim that throws is reported with exit 1 and the receipt kept; the receipt's file is checked up front (folder, directory, writable, not a file the erasure depends on) by a probe file and the target itself.

**Why.** Reclaim appends no event, so the receipt's head is the same before and after it, and a receipt lost to a reclaim failure could not be issued again.

**Result.** Exit 1 tells a script the log was not reclaimed; the receipt and the erasure stand. A window remains between the check and the write (a disk filling); a rename failure then names the temporary file.

**Consequence.** Nothing.
