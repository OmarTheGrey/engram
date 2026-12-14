---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: PC13
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/tests/test_label_audit.py
  - research/tests/test_prereg.py
  - research/tests/test_cluster.py
  - research/tests/test_interim_tier.py
supersedes: none
---

**What.** Five test failures met after the first commit, each with its fix.

**Why.** (1) Four existing CLI tests of the label audit copied the real config and swapped its members, so the new `readers` named members the copy no longer had. (2) The tables test read only the first id of the evaluation plan's "F3, F4" row. (3) mypy refused interval arithmetic on optional floats in `test_cluster.py`. (4) A rewrite read `(p or 1.0) < 0.01`, false when p is 0.0. (5) Card PC12's test forbids "Wilson" in the interim section, which an amendment had named.

**Result.** (1) The helpers leave `readers` out. (2) It reads every id of a first cell. (3) A typed `span` helper asserts first. (4) It tests for None. (5) An unsupported interim rate now gives its count and no interval.

**Consequence.** Each test now holds the behaviour it names.
