---
date: 2026-12-05
author: claude-orchestrator
type: measurement
card: TW21
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/results/MANIFEST.md
  - research/configs/leakage.json
  - packages/cli/test/parity.test.ts
  - uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json
supersedes: docs/log/2026-12-04-e8-20-measurement-leakage.md
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun alone on card TW21's branch (main at bda5d83e), so the CLI and TUI suites probe `engram ingest scan` and `engram ingest stage`. A proof of concept on fixtures, never a hypothesis result.

**Why.** Main's row (9be727e3, 3,588 probes) did not count the two commands; the plan's rule 2 lets this row move where its card names it.

**Result.** CLI probes 824 to 840 and TUI 828 to 844 (each of the four probe actors 4 more, the two commands in two passes), the member control 206 to 210 and 207 to 211, 3,620 probes in all, leaks 0, suite passed; sha256 30b5f9259f4656c1ad0df3c590dcbcbb05c794eea85bd4941eb026114a14dd95, MANIFEST commit cd4b4dda (rerun after the rebase onto 34f8ba98: the same bytes). The two MCP tools are probed in `packages/cli/test/mcp-cli-tools.test.ts`, outside the row, as card E8.20's tools are.

**Consequence.** The register and the results page cite the new bytes.
