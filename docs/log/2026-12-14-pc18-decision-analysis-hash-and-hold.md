---
date: 2026-12-14
author: claude-orchestrator
type: decision
card: PC18
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/analysis/freeze.py
  - research/scripts/analysis_hash.py
  - "make analysis-hash"
supersedes: none
---

**What.** The hash of `research/analysis/` is the sha256 of the sorted lines "path, tab, sha256" over every file but Python's caches, each file hashed with "\r\n" made "\n"; the script's own sha256 beside it. A thesis table config's `hold_to` (an object or a JSON file `make analysis-hash JSON=1 HOLD=<file>` writes) names the recorded hash; on a mismatch the script refuses unless `--deviation` names an entry under `docs/log/`, whose path and sha256 the result records. The checker lives in `research/analysis/`, so the hash covers it.

**Why.** The pre-registration says what each hash covers (`research/analysis/`, and the script); a checkout's line endings must not move it; a deviation is a logged decision, named by its entry. No tag was made.

**Result.** `make analysis-hash` prints the hash today.

**Consequence.** At the tag, record the printed hash and add `hold_to` to the four thesis configs.
