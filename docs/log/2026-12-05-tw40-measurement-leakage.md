---
date: 2026-12-05
author: claude-orchestrator
type: measurement
card: TW40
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
supersedes: docs/log/2026-12-05-tw31-measurement-leakage-row.md
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun on card TW40's branch rebased onto main at bdbfecb1 (cards TW6 and TW31 in), so the HTTP suite probes `POST /consent`, `/consent/declare` and `/consent/withdraw`, and the CLI and TUI suites probe `engram consent list`, `declare` and `withdraw`. A proof of concept on fixtures, never a hypothesis result.

**Why.** The card names this row; the plan's rule 2 lets it move where its card says so.

**Result.** HTTP probes 1,433 to 1,551, CLI 872 to 976, TUI 876 to 980, the member controls 26 to 30 more each; 3,749 probes to 4,075, leaks 0; sha256 7991a1c41966c302d85528bdc55b69e19c8c8b933fd4d1717a34df6036527a96, MANIFEST commit 3e8bb0bf. A run before the rebase, over main at aac8bb68, gave the same deltas (3,644 to 3,970). The MCP consent tools are probed in the agent profile's own leak suite, outside the row.

**Consequence.** The register and the results page cite the new bytes.
