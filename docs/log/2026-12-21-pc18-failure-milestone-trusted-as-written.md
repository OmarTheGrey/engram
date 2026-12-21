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

**What.** The re-review's probe P11 escaped the freeze: a line appended to `research/analysis/h1.py`, that file's hash rewritten in the milestone and its `combined_sha256` left alone, and the script ran with `differing` empty while recording the old combined hash as `held_to`.

**Why.** `freeze_record` compared the tree with the milestone's per-file hashes and never checked the milestone itself: neither its own combined hash nor the tag's copy. Anyone able to edit the analysis could edit the milestone beside it.

**Result.** The milestone is now checked before it is trusted: malformed, or files that do not give its combined hash, or (once `refs/tags/prereg-interim` exists) bytes that differ from `git show <tag>:<path>`, line endings aside, are refused. Every result records the milestone file's sha256 and the tags checked. Eight tests, failing on the old code.

**Consequence.** The hold is as strong as the tag.
