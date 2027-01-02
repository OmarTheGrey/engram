---
date: 2027-01-02
author: claude-orchestrator
type: change
card: GV59
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/bench/guard.ts
  - research/scripts/perf_budget.py
  - packages/core/test/bench/guard-harness.test.ts
  - research/tests/test_perf_budget.py
supersedes: none
---

**What.** The guard harness's table finds its candidates by the text index. The plane's own match is the override, `--retrieval plane`, and a table on it calls itself no result.

**Why.** The index is the product's default since card GV67, and the lead approved on 2027-01-02 that the official table (proposal P9) measures the guard with it. Card PC21 found the harness still took the other.

**Result.** The samples' header and the table name the search that ran. Over eighty guards of the workload both searches return the same items in the same order under the same rules, with the same reason recorded. Samples taken before name no search and are no result. An append that would mix the two is refused.

**Consequence.** `research/configs/guard-workload.json` is pinned and unchanged, its `store` sentence with it. The parity cells keep the plane's match. No table was taken.
