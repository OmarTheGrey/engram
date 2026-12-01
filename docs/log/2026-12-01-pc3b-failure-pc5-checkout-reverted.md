---
date: 2026-12-01
author: claude-agent
type: failure
card: PC3
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - docs/tasks/PC5.md
supersedes: none
---

**What.** While mutation-checking the new test of the exported caps, a `git checkout` of `docs/tasks/PC5.md`, meant to undo the mutant, also undid the uncommitted change of its caps to 228.86 and 16.20.

**Why.** The same mistake as earlier on this card: the change had not been committed before the mutation.

**Result.** The two values were written again, and the test and its file pass (333 tests with `test_run_limits.py`) before the commit; the mutant, B1's inline cap at 16.21, had failed the test as it should.

**Consequence.** Mutate only committed files, and restore from the commit.
