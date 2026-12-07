---
date: 2026-12-07
author: claude-orchestrator
type: measurement
card: TW8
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
supersedes: docs/log/2026-12-05-tw40-measurement-leakage-fix-pass.md
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun on card TW8's branch at c6f99f17 (its review fix pass), over main at 29e8f5db, so the HTTP suite probes `POST /twin/confirm` and `/twin/confirm/check`, each also with a statement `id` under every canary id, and the CLI and TUI suites probe `engram twin confirm` and its `--check`. A proof of concept on fixtures, never a hypothesis result.

**Why.** The card names this row; the plan's rule 2 lets it move where its card says so.

**Result.** HTTP probes 1,727 to 1,951 (denied-and-missing comparisons 746 to 848, all 102 new ones alike), CLI 1,128 to 1,240, TUI 1,132 to 1,244; 4,555 probes to 5,003, leaks 0; sha256 8bdd5cb8fcc060501cffebdac9970996707d051635d9e0bf66bba663d303e126, MANIFEST commit c6f99f17. The MCP tool `twin_confirm` is probed in the agent profile's own leak suite, outside the row.

**Consequence.** The register and the results page cite the new bytes.
