---
date: 2026-12-02
author: claude-agent
type: change
card: E9.14
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tui/asks.ts
  - packages/cli/test/tui/asks-erase.test.ts
supersedes: none
---

**What.** Verification finding E914V-5 fixed: the TUI's erase confirmation says, when --reclaim is given, that it then runs secure_delete, a VACUUM that rewrites the whole log, and a truncating checkpoint.

**Why.** The confirmation named the receipt but not the reclaim.

**Result.** Tested with and without the flag.

**Consequence.** Nothing.
