---
date: 2026-12-01
author: claude-agent
type: finding
card: PC4
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - research/scripts/consolidate_log.py
  - docs/log/2026-11-28-e1-7-measurement-guard-rows.md
  - docs/log/2026-11-28-e2-15-measurement-guard-rows.md
  - docs/log/2026-11-28-e2-15-measurement-review-reruns.md
  - docs/log/2026-11-28-e2-17-measurement-leakage-row.md
  - docs/log/2026-11-28-e2-19-measurement-guard-reruns.md
  - docs/log/2026-11-28-e2-21-measurement-mutation-audit-merged.md
  - docs/log/2026-11-28-e2-21-measurement-repro-rows.md
  - "make thesis OUT=<scratch folder>"
supersedes: none
---

**What.** `make thesis` fails on main at #181, so the committed thesis drafts cannot be regenerated and still date from #129.

**Why.** Card PC4's phrasing check reads the drafts, and one draft sentence (from the Gate D answers entry) states store independence above its tier.

**Result.** Run into a scratch folder, the consolidation refuses seven measurement entries of 2026-11-28 (cards E1.7, E2.15, E2.17, E2.19, E2.21), ten problems in all: each names its config only inside a command, not as a path under `research/configs/`, and three name no results file. PC4 supersedes the Gate D entry and lets the draft sentence stand by an exemption in `research/configs/claims.json`, which fails once the drafts no longer hold it.

**Consequence.** For the orchestrator: superseding those seven entries with their config paths lets `make thesis` run; the exemption is then removed.
