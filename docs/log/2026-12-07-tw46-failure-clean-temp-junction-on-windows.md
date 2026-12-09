---
date: 2026-12-07
author: claude-agent
type: failure
card: TW46
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - scripts/test/clean-temp.test.ts
supersedes: none
---

**What.** `make test` for card TW46 on Windows failed two tests. The parity test of `packages/cli` timed out at 30 seconds under the full suite and passed alone, 37 of 37. The clean-temp test "a symbolic link or junction is never followed" fails every run: its cleanup at line 354 calls `rmSync` on the junction it made, and Node answers "Path is a directory".

**Why.** The clean-temp failure is in the test's own cleanup, not in `make clean-temp`, and occurs on main at bfa211f5 without this card's change.

**Result.** TW46 touches neither file. Its acceptance test, `make lint`, `make lint-docs` and `make api-check` pass.

**Consequence.** The junction cleanup needs a Windows fix in its own card, for the lead to assign.
