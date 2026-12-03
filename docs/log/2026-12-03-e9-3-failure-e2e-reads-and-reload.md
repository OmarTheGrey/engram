---
date: 2026-12-03
author: claude-agent
type: failure
card: E9.3
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - test/e2e/knowledge.e2e.test.ts
supersedes: none
---

**What.** The e2e test's first run failed three tests: it expected one read per item, and it looked for the lineage after a change of viewer.

**Why.** The inspector's lanes read is one of dana's reads (a finding entry), and the Knowledge screen remounts per viewer, so the source chosen earlier is gone.

**Result.** "expected 2 to be 1" on the reads, and a 30 s timeout on `lineage-supersedes`; the test now compares the listed reads with the log's, and opens the source again before resolving. 4 of 4 pass.

**Consequence.** None for the code.
