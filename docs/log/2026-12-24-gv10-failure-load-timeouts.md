---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/operator-key.test.ts
  - packages/cli/test/review-verification.test.ts
  - packages/cli/test/tui/reach.test.ts
supersedes: none
---

**What.** In full runs, tests bound by time failed: in cli, operator-key's doctor, review-verification's P3-16 and the TUI palette's reach test (30 and 60 second timeouts); in core, cedar's generated policies, no-bypass-hook2's N5 (30.8 s against 30 s), secrets' admission timing and twin temporal's 5,000 names. Run alone, the cli files passed (96 tests) and the core files passed (618 tests).

**Why.** Load: other agents' suites ran on the machine at the time; none of the three touches clearance or the read path.

**Result.** Counted as load, not a defect.

**Consequence.** None for the card.
