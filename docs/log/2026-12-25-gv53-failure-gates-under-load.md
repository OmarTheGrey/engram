---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV53
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/server/test/noninterference.test.ts
  - packages/core/test/bench/guard-harness.test.ts
  - packages/cli/test/parity.test.ts
supersedes: none
---

**What.** The third attempt's whole-project runs, beside other cards' suites, failed 14 core tests in 11 files, 3 server tests in 3 files and 25 CLI tests in 12 files. Nearly all were time limits, stalled Postgres statements or Windows file locks.

**Why.** Several suites ran at once, before the shared gate queue.

**Result.** Each failing file was rerun alone at its own limits. All passed but two: supersede.test.ts, a real defect (gv53-failure-expired-test-key), and noninterference.test.ts, whose first failing test passed while another met one INSERT with no answer in 35 seconds. The CLI's three assertion failures were real too (gv53-failure-cli-goldens).

**Consequence.** Through the queue, `make test-invariants` passes whole, noninterference.test.ts included (50 of 50).
