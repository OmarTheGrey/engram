---
date: 2026-12-08
author: claude-orchestrator
type: measurement
card: TW16
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/results/MANIFEST.md
  - research/configs/leakage.json
  - packages/server/test/leakage.test.ts
  - packages/cli/test/parity.test.ts
  - uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json
supersedes: none
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun by its script on card TW16's branch rebased onto `origin/post-dogfood` at d5906040 (card TW14's probes in), so the HTTP suite also probes `POST /twin/ask-person`, `/twin/asks` and `/approvals/answer`, and the CLI and TUI suites `engram twin ask-person`, `twin asks` and `review answer`. A proof of concept on fixtures, never a hypothesis result.

**Why.** The card names this row; the plan's rule 2 lets it move where its card says so.

**Result.** Against the row with card TW14's probes (3c2dbc75): HTTP probes 2,355 to 2,499, CLI 1,560 to 1,704, TUI 1,564 to 1,708, MCP 520 and pi 48 unchanged; 6,047 probes to 6,479, leaks 0, the suites passing; the denied-and-missing comparisons and the parity operations unchanged. sha256 7d0ad0e24d87ecd733b358b5de4650ab065135d095579ffc38b14179e57d344e, MANIFEST commit 18284cae.

**Consequence.** The register and the results page cite the new bytes.
