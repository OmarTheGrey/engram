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
supersedes: docs/log/2026-12-09-tw62-measurement-leakage.md
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun by its script on card TW62's branch after its review fix pass, on e329d096 (cards TW17 and TW42 in). A proof of concept on fixtures, never a hypothesis result.

**Why.** The fix pass changed the person acts' routes (key records, notices, imports as the person), and the rebase onto card TW17 had taken its row, which lacked this card's probes.

**Result.** Against card TW17's row at 8681ddb8: HTTP probes 3,233 to 3,987, CLI 1,916 to 1,984, TUI 1,920 to 1,988, MCP 552 and pi 48 unchanged; 7,669 probes to 8,559, leaks 0 in every suite; denied-and-missing comparisons over HTTP 1,194 to 1,744, 1,642 alike and the rest characterised as before (`write`, `checkWrite`). sha256 42b7354cd27f727915d50203c14119d674f2207b5510274849e6220a62288afc.

**Consequence.** The MANIFEST row, the register and the results page regenerated.
