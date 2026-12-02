---
date: 2026-12-02
author: claude-agent
type: failure
card: ERASE-RES
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/adopt.ts
  - docs/decisions/0010-retention-retires.md
supersedes: none
---

**What.** The review of the card's first pass found three important defects: the purge could delete a record the person edited after the listing (ERASE-RES-1), neither guard of `owed` was pinned alone (ERASE-RES-2), and the redaction row's SQLite byte tiers fell for a reason the register did not state (ERASE-RES-3); and two minor ones.

**Why.** The purge decided on the listed bytes and rechecked only the log; my mutation check saw both guards survive alone and kept them as defence in depth; the measurement entry named the page reuse, the register did not.

**Result.** Each fixed in this fix pass, one entry each; the review's probes are tests now.

**Consequence.** None beyond the fixes.
