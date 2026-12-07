---
date: 2026-12-07
author: claude-orchestrator
type: measurement
card: TW11
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/results/MANIFEST.md
  - research/configs/leakage.json
  - packages/server/test/leakage.test.ts
  - packages/cli/test/parity.test.ts
  - "uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json"
supersedes: docs/log/2026-12-07-tw8-measurement-leakage.md
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun on card TW11's branch at f9229f95, rebased over main at de9602f8 (cards TW12 and TW8 in), so the HTTP suite probes `POST /withhold` (every canary id and a facet), `/withhold/release` (every id), `/withholds`, `/pause` and `/resume`, and the CLI and TUI suites probe `engram withhold list`, `set` and `release`, `engram pause` and `engram resume`. A proof of concept on fixtures, never a hypothesis result.

**Why.** The card names this row; the plan's rule 2 lets it move where its card says so.

**Result.** Against main's row: HTTP probes 2,079 to 2,223, CLI 1,320 to 1,464, TUI 1,324 to 1,468, MCP and pi unchanged; 5,291 probes to 5,723, leaks 0, the suite passed; sha256 557d58bc6c92e42b73f8c3fb5c05e925400091484adf0836c6b6523b61761632, MANIFEST commit f9229f95.

**Consequence.** The register and the results page cite the new bytes.
