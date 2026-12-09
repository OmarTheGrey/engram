---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW23
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/test/git.test.ts
  - packages/ingest/src/cache.ts
supersedes: none
---

**What.** Earlier commit counts were matched by `stats:<path>@<period>` alone, across every repository the person had staged.

**Why.** Two repositories with the same folder and year collided: a second repository's count was staged with a wrong "the count changed, replaces" note, or, when both repositories had the same folder name, dropped as already staged.

**Result.** The review's probe showed both. `stagedCounts` now takes the repository's root and matches only counts whose cached source path is that root. The acceptance test stages alpha then beta (no note) and one/app then two/app with different histories (the second count staged).

**Consequence.** Two clones with the same HEAD still share one source hash, so a span check over a count could find the other clone's words; left open.
