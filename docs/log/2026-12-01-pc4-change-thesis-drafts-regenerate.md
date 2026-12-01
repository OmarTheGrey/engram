---
date: 2026-12-01
author: claude-agent
type: change
card: PC4
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - docs/log/2026-12-01-pc4-finding-restated-e1-7-guard-rows.md
  - docs/log/2026-12-01-pc4-finding-restated-e2-15-guard-rows.md
  - docs/log/2026-12-01-pc4-finding-restated-e2-15-review-reruns.md
  - docs/log/2026-12-01-pc4-measurement-restated-e2-17-leakage-row.md
  - docs/log/2026-12-01-pc4-measurement-restated-e2-19-guard-reruns.md
  - docs/log/2026-12-01-pc4-measurement-restated-e2-21-mutation-audit-merged.md
  - docs/log/2026-12-01-pc4-measurement-restated-e2-21-repro-rows.md
  - docs/log/2026-12-01-pc4-measurement-restated-e8-8-leakage-row-rerun.md
  - docs/log/2026-12-01-pc4-measurement-restated-e8-8-leakage-row.md
  - research/thesis/drafts/design.md
  - docs/research/results.md
  - "make thesis"
supersedes: none
---

**What.** Nine entries supersede the nine measurement entries `make thesis` refused (documentation convention, rule 5), each with its body unchanged, and the thesis drafts and the results register are regenerated.

**Why.** The coordinator asked for the fix in this pull request if it was small and touched documents only; it is.

**Result.** Six stay measurements, each with its results file's config added as a path (leakage, the gate mutation audit, the Cedar properties, the fault injection, GateMem's reach). The three guard reruns of cards E1.7 and E2.15, which cite no results file, are restated as findings, the right type for them. `make thesis` now writes all ten drafts; the register's recorded-by links name the restated entries.

**Consequence.** The drafts are current with the log; the claims ledger has no exemption left.
