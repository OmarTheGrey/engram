---
date: 2026-12-08
author: claude-orchestrator
type: failure
card: TW-ROUND2
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - "git log --oneline 499be982..b93ae262"
  - docs/absorbed.md
supersedes: none
---

**What.** Squash-merging a stacked pull request's base left the upper branch conflicting: TW37 (#287) under TW59 (#288), and TW46 (#284) under TW25 (#285).

**Why.** A squash writes the base's changes as one new commit, so the upper branch's copies of the same changes no longer share history with `post-dogfood`.

**Result.** Each was resolved by merging `post-dogfood` into the upper branch, a merge commit, never a rebase or force push. On `cells-tw59` TW59's `preregistration.md` was kept, which already held U8 to U10 unchanged. On `cells-tw25` `temporal.ts` and its test were taken from the base, the ingest tests' TW23 and TW25 blocks and the absorbed rows joined, and biome's import sort fixed; lint and lint-docs exited 0.

**Consequence.** Merge a stack from the bottom and refresh each upper branch before its merge.
