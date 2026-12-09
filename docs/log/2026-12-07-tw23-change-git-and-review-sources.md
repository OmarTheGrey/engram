---
date: 2026-12-07
author: claude-agent
type: change
card: TW23
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - make test-one T=packages/ingest/test/git.test.ts
  - packages/core/test/unit/ingest.test.ts
supersedes: none
---

**What.** The stage command takes a git repository (`--git`) and a saved `gh api` review file (`--reviews`) beside the sessions.

**Why.** Card TW23: authored work is evidence of expertise, staged as `tool` rows the person can grant, never quoted as knowledge.

**Result.** git runs with no shell and `--name-only`, so no diff or file content is read. Each of the person's commits is one `import` candidate, its hash the locator, and core's `commitCounts` and `commitStatement` give the `tool` rows, the same words on every run. The person's review comments are `import`; others' are offered as `external` only with `--include-others`. The acceptance test passes, 8 of 8, and core's statistic has 5 new unit tests. Core's `packages/core/src/ingest.ts` gained the pure statistic only; no pilot path calls it.

**Consequence.** A person's twin can state expertise from history, and the gate decides every row.
