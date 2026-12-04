---
date: 2026-12-04
author: claude-agent
type: decision
card: HOOK2
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/no-bypass-hook2-precision.test.ts
supersedes: none
---

**What.** The review's harness folder held its false-positive commands (prec.txt, star.txt) but not the table's "should be" column, so each row's verdict was decided from the stated rule and pinned as a test.

**Why.** The coordinator asked that each row end at its "should be" column and become a test.

**Result.** Of 173 rows, 154 pass under both readings and 15 under the POSIX reading only (bare `*`, which PowerShell matches against `.claude`); 4 are refused under both: `grep -rn foo ..` and `rg foo ..` (with the project directly in the home, `..` is the home folder holding the keys), `iex (irm ...)`, and `ls -d .*` (it names `.claude`).

**Consequence.** If the review's column differs, the row's expected booleans in `no-bypass-hook2-precision.test.ts` say exactly where.
