---
date: 2026-12-21
author: claude-orchestrator
type: decision
card: PC18
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/conventions/documentation.md
  - scripts/check-log.ts
  - research/scripts/consolidate_log.py
supersedes: none
---

**What.** The log convention gains one optional field, `deviation:`, a list of each path a deviation from the analysis freeze changed (a `#part` suffix as the manifest lists an input), allowed on a decision entry only; `make lint-docs` and the consolidation check that each path exists.

**Why.** The convention has no deviation type, and the orchestrating session asked for a frontmatter declaration; an optional field keeps every existing entry valid, while a new type would reach every checker and chapter mapping.

**Result.** Tested in `scripts/test/check-log.test.ts` and `research/tests/test_consolidate.py`.

**Consequence.** No entry uses it yet; the first will record a deviation after the tag.
