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

**What.** Before the `prereg-interim` tag exists the milestone had no anchor: an uncommitted milestone, rewritten so its files gave its own combined hash, was accepted, and a clone without fetched tags passed silently.

**Why.** The second pass checked the milestone against itself and against the tag, and nothing else; with no tag, only the self-check ran.

**Result.** The milestone must be committed, tracked and its text unchanged against HEAD (line endings aside). Each result records `tag_check`: whether it ran, and when no tag is found locally, that the milestone was checked against its own hash and HEAD only. No network is used to look for the tag. Three tests, failing on the old code.

**Consequence.** A rewrite must be committed to pass before the tag, leaving it in history.
