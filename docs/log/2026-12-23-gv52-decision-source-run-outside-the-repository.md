---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV52
chapter: design
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/judge-check.ts
  - research/scripts/judge_check.py
  - packages/runner/test/judge-check.test.ts
  - research/tests/test_judge_check.py
supersedes: none
---

**What.** A judge-check source run or config outside the repository (named with `JC_SOURCE_RUN=`) is recorded in draw.json and the count as `<outside the repository>`, never its path; research/scripts/judge_check.py refuses a draw.json naming any absolute path or one that climbs out of the repository.

**Why.** An absolute path carries a machine's folder names, a home folder's among them, into gv-judge-check.json. Refusing such a folder outright would block a run read from another worktree or a merged shard folder; the marker keeps the run usable, and `results_sha256` still ties it to its run, so a resume onto another run is still refused.

**Result.** The runner test asserts the marker and that neither the folder nor the temporary folder's path appears in draw.json; the script refuses six planted outside paths (two absolute, two climbing out, two home folders) and accepts the marker.

**Consequence.** Fixed before E7's live run.
