---
date: 2026-12-02
author: claude-agent
type: measurement
card: E9.14
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - research/configs/audit-report.json
  - research/configs/leakage.json
  - research/results/h1-audit-report.json
  - research/results/h1-leakage.json
supersedes: docs/log/2026-12-01-e9-14-measurement-guard-rows.md
---

**What.** The two guard rows rerun alone after the fix pass: h1-audit-report (its module exports `headAt`) and h1-leakage (its CLI suite holds the two exemptions).

**Why.** The guard: no other committed result moves.

**Result.** Both reproduce: d5038406...0c5e and 414af1db...ecab, as in the MANIFEST.

**Consequence.** The orchestrator's full run covers the rest.
