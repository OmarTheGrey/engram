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
supersedes: docs/log/2026-12-09-tw62-measurement-leakage-after-review.md
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun by its script on card TW62's branch after its second review, rebased onto 95f76ee1 (card TW19 in). A proof of concept on fixtures, never a hypothesis result.

**Why.** The rebase took card TW19's row, which lacks this card's probes, and the second review changed the person acts' routes.

**Result.** Against card TW19's row at 5e154e80: HTTP probes 3,305 to 4,059, CLI 1,956 to 2,024, TUI 1,960 to 2,028, MCP 552 and pi 48 unchanged; 7,821 probes to 8,711, leaks 0 in every suite; denied-and-missing comparisons over HTTP 1,194 to 1,744, 1,642 alike and the rest characterised as before (`write`, `checkWrite`). sha256 199a576a6b02476bfb3b18f3c88f02ade5a1b40bee8087b55ca8115f941d9fb9.

**Consequence.** The MANIFEST row, the register, the results page and the claims ledger regenerated.
