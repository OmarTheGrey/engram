---
date: 2026-12-09
author: claude-orchestrator
type: measurement
card: TW18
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
supersedes: none
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun by its script after card TW18 added seven routes, their CLI and terminal commands, and a held-path block in the HTTP suite; rebased onto `origin/post-dogfood` at e329d096 (card TW42 in), the same bytes before and after the rebase. A proof of concept on fixtures, never a hypothesis result.

**Why.** The round's addendum: new routes regenerate the row by its script.

**Result.** Against the base's row (8681ddb8): HTTP probes 3,233 to 3,476, CLI 1,916 to 2,204, TUI 1,920 to 2,208, MCP 552 and pi 48 unchanged; 7,669 probes to 8,488, leaks 0, the suites passing; HTTP's denied-and-missing comparisons 1,194 to 1,365, all alike but the pinned 102. sha256 127832b6 to 455036bdab11937e91171865303f887eb5e6069e5ea15421ddb34e27e0c04bd0. The MANIFEST's commit column waits for a follow-up.

**Consequence.** The register and the results page cite the new bytes (`make results-register`, `make results-page`, regenerated; the claims ledger unchanged).
