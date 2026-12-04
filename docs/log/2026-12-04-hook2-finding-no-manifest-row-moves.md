---
date: 2026-12-04
author: claude-agent
type: finding
card: HOOK2
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - research/configs/crosswalk.json
  - research/configs/leakage.json
  - packages/runner/src/conditions.ts
supersedes: none
---

**What.** No MANIFEST row's bytes can move: no research script calls the shell check, and the runner's pi sessions configure no store root or protected path, so `shellBypass` returns before any new rule.

**Why.** The guard asks for every row whose inputs reach `packages/core/src/no-bypass.ts`; only the crosswalk reads the no-bypass test files, and only by their names.

**Result.** Rerun alone, each sha256 unchanged: `h1-crosswalk` (`research/configs/crosswalk.json`) `ecd7f3df...e0`, and `h1-leakage` (`research/configs/leakage.json`, named by the brief though its suites never call the shell check) `9ed2ecef...2c` before the rebase and `1993bb95...a8` after it, main's own bytes once card E8.20 moved the row; no named test was renamed.

**Consequence.** Nothing for the orchestrator's `make test-repro`.
