---
date: 2026-12-09
author: claude-orchestrator
type: measurement
card: TW62
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/results/MANIFEST.md
  - research/configs/leakage.json
  - packages/server/test/leakage.test.ts
  - uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json
supersedes: none
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun by its script on card TW62's branch rebased onto 1f00fa9e (cards TW22, TW24 and TW34 in), the HTTP suite now probing `/acts/plan`, `/notices`, `/notices/seen`, `/items/import` and `/keys/record`, and the CLI and TUI suites `engram notices`. A proof of concept on fixtures, never a hypothesis result.

**Why.** New routes and a command; the plan's rule 2 lets this row move where its card says so.

**Result.** Against the row at ae577742: HTTP probes 3,085 to 3,839, CLI 1,788 to 1,856, TUI 1,792 to 1,860, MCP and pi unchanged; 7,265 probes to 8,155, leaks 0 in every suite; denied-and-missing comparisons over HTTP 1,084 to 1,634, all alike. sha256 b3fdb942f9d9e33740831fc74a5418c4eaa9903cbcd1bc821b3a2a62a9f995c5.

**Consequence.** The register and the results page regenerated.
