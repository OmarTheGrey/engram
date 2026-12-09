---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW62
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/tests
supersedes: none
---

**What.** The reviewer reran `h1-leakage` and the research pytest suite on the branch before the fix pass.

**Why.** An independent check of the card's one moving row and the Python side.

**Result.** The review reports both matched the branch: the leakage row's sha256 equal to its MANIFEST entry, and pytest passing. The fix pass then moved `h1-leakage` again (new probes), recorded by its own measurement entry.

**Consequence.** None.
