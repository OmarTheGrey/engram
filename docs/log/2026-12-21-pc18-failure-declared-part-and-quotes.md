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

**What.** A deviation declaring `x.json#items` covered a change to `x.json#other`, and a declared path in single quotes kept them.

**Why.** The third pass compared declared paths with the `#part` suffix stripped, and stripped only double quotes from a frontmatter item.

**Result.** Declared paths are compared whole with the differing entries, so a part covers that part alone; a declared item in matching single or double quotes is read without them. Two tests, failing on the old code.

**Consequence.** A deviation of an input part must name that part.
