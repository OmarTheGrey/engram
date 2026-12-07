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
supersedes: docs/log/2026-12-06-tw12-measurement-leakage.md
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun on card TW8's branch at 57d832bb, rebased over main at 5b61c263 (card TW12 in), so the HTTP suite probes `POST /twin/confirm` and `/twin/confirm/check`, each also with a statement `id` under every canary id, and the CLI and TUI suites probe `engram twin confirm` and its `--check`. A proof of concept on fixtures, never a hypothesis result.

**Why.** The card names this row; the plan's rule 2 lets it move where its card says so.

**Result.** Against main's row: HTTP probes 1,855 to 2,079 (denied-and-missing comparisons 797 to 899, all 102 new ones alike), CLI 1,208 to 1,320, TUI 1,212 to 1,324; 4,843 probes to 5,291, leaks 0; sha256 5bfe90aedcf93b002525ac81f836307094cff7587424291647169b19f5eff917, MANIFEST commit 57d832bb.

**Consequence.** The register and the results page cite the new bytes.
