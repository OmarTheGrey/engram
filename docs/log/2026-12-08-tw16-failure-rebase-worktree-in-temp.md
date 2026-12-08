---
date: 2026-12-08
author: claude-orchestrator
type: failure
card: TW16
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - research/results/MANIFEST.md
supersedes: none
---

**What.** To rebase while the MANIFEST rows reran in the card's worktree, the branch was rebased in a second worktree under the session's temporary folder, and its tests run there: 135 suites failed to load, as did embedded Postgres.

**Why.** The install under that long temporary path was incomplete: `@opentelemetry/exporter-trace-otlp-http` lost its package `imports` map (`#platform` not defined) and embedded Postgres lost `pg_ident.conf.sample`. The code was not at fault: `make api-check` passed there.

**Result.** The rebased commits were taken into the card's own worktree, the second worktree removed, and every gate and row rerun on the rebased code in the card's worktree; the rows begun before the rebase were stopped and rerun.

**Consequence.** Keep a worktree under `.claude/worktrees/`.
