---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV52
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/log/cut.ts
  - packages/core/src/log/segment.ts
  - packages/core/test/unit/log/segment-label.test.ts
  - docs/log/2026-12-23-gv52-change-review-fix-pass.md
  - docs/tasks/GV47.md
supersedes: none
---

**What.** The second review's smaller points, each missed by fix pass 1. The segment verifier took the label's envelope out of any body, whatever its entry's sealed list said (not exploitable: the bodies' root caught it). A label was padded by UTF-16 units while its check counts UTF-8 bytes (harmless while a category is ASCII). Comments in guard.ts and disclosure.ts still said each candidate is judged as a read by id of its own spelling. The fix-pass entry cited the uncommitted PR.md for its gates; GV47's status line linked the superseded entry; the source-run entry said three planted paths where the test has six.

**Why.** Fix pass 1 checked each blocking finding, not the text around it.

**Result.** Tests first where code changed (ea8bbcbb6: the stray key and the padding each failed), then fixed; the documents corrected before merge.

**Consequence.** None beyond the fixes.
