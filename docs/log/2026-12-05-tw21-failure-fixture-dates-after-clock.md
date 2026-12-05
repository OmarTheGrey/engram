---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW21
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/src/stage.ts
  - packages/cli/test/helpers.ts
supersedes: none
---

**What.** Card TW21's first fixtures were dated 30 November 2026, after the CLI tests' clock of 25 October.

**Why.** A staged row's `valid_from` is the record's own time, so a read at the earlier clock would not have returned it, and the acceptance test's last step (bob reads a granted prompt) would have failed for a reason that is not the card's.

**Result.** The fixtures were regenerated dated 30 September 2026 before the implementation, and the failing-test commit amended. A real record is always earlier than its staging.

**Consequence.** None for the code.
