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
supersedes: docs/log/2026-12-07-tw13-measurement-leakage.md
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun on card TW11's branch at e23a1dc9, rebased over main at a558a420 (cards TW12, TW8 and TW13 in), so the HTTP suite probes `POST /withhold` (every canary id and a facet), `/withhold/release` (every id), `/withholds`, `/pause` and `/resume`, and the CLI and TUI suites probe `engram withhold list`, `set` and `release`, `engram pause` and `engram resume`.

**Why.** The card names this row; the plan's rule 2 lets it move where its card says so.

**Result.** Against main's row: HTTP probes 2,143 to 2,287, CLI 1,352 to 1,496, TUI 1,356 to 1,500, MCP and pi unchanged, denied-and-missing comparisons unchanged (906); 5,419 probes to 5,851, leaks 0, the suite passed; sha256 151643755489817ec045ea013400d3a73221d0662cce48120b9ef76523da2071, MANIFEST commit e23a1dc9. A run on the branch before card TW13 merged gave 5,723 probes (557d58bc), now superseded.

**Consequence.** The register and the results page cite the new bytes.
