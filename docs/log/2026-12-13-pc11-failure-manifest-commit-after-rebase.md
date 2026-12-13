---
date: 2026-12-13
author: claude-agent
type: failure
card: PC11
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - research/tests/test_research_scripts.py
supersedes: none
---

**What.** After the rebase onto post-dogfood (#316 to #318), `test_each_manifest_file_has_one_row_and_its_commit_is_in_the_history` failed: the two PC11 MANIFEST rows named a branch commit the rebase had rewritten.

**Why.** A rebase gives every branch commit a new hash, so a row naming a branch commit points outside the history.

**Result.** Both rows now name the rebased fix-pass commit, `4c356abf`; the test file passes alone (45 tests), and the full suite's other 1,390 tests passed. The follow-up names the squash commit after merge.

**Consequence.** A later rebase repeats this step.
