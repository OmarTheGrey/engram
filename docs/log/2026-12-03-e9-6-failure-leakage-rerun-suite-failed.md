---
date: 2026-12-03
author: claude-agent
type: failure
card: E9.6
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/configs/leakage.json
supersedes: none
---

**What.** Of three reruns of the leakage row on the tree merged with main, the second wrote `"suite_passed": false` with every count unchanged.

**Why.** The suites' run failed that once; the script records the verdict beside the counts. It printed nothing a filter on FAIL, timeout or Error caught on the third run, which passed, so the second's cause is not known; the machine was running other agents' suites at the time.

**Result.** The first and third runs wrote the same bytes, sha256 42f221fde079b78f15672842fc56aa7564c491d8006ce82dce3a534ad79a989c, the committed ones; the server project's 230 tests, the leakage suite among them, pass on the merged tree.

**Consequence.** The orchestrator's serial `make test-repro` reruns the row once more.
