---
date: 2026-12-03
author: claude-agent
type: decision
card: E8.7
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - packages/server/test/leakage-kit.ts
  - docs/tasks/backlog.md
  - research/results/h1-leakage.json
supersedes: docs/log/2026-12-03-e8-7-finding-leakage-seed-lints.md
---

**What.** Lint events are not added to the leakage seed in this pass; the backlog row is raised to name the member-side case that would have caught E8.7-1.

**Why.** The kit is shared by four suites; the case needs an expired canary in a scope a member probe reads and a member probe that resolves its finding, a new canary class, not a cheap edit.

**Result.** E8.7-1 is covered by the core and contract tests; the leakage row reran byte for byte (sha256 12cee950...).

**Consequence.** Backlog row "Lint events in the leakage seed".
