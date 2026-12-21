---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: PC18
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/analysis/freeze.py
  - research/tests/test_freeze.py
supersedes: none
---

**What.** A deviation entry reading "Not a deviation of research/analysis/cluster.py" was accepted for a change to that file: the entry's body contained the word and the whole path.

**Why.** The second pass looked for the word "deviation" and each path in the body, so a sentence denying the deviation declared it.

**Result.** The entry's frontmatter must declare it: a `deviation:` list of each changed path, on a decision entry; the body must still call itself a deviation and name each path whole. The declared paths are recorded with the entry. Four tests, failing on the old code.

**Consequence.** A deviation is a field a script reads, not a sentence it guesses at.
