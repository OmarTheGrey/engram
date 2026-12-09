---
date: 2026-12-08
author: claude-orchestrator
type: measurement
card: TW24
chapter: results
pillar: twin
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/configs/leakage.json
  - research/results/MANIFEST.md
  - "uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json"
supersedes: docs/log/2026-12-07-tw11-measurement-leakage.md
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun on card TW24's branch at 01a2dfe5, over main at 499be982, so the HTTP suite probes `POST /approvals` with a batch, source and facet and `POST /approvals/batch` (plans and acts), and the MCP agent profile's suite probes `memory_approvals` with the three filters and `memory_approve_batch`.

**Why.** The card names this row; the plan's rule 2 lets it move where its card says so.

**Result.** Against main's row: HTTP probes 2,287 to 2,591, MCP 595 to 671, CLI, TUI and pi unchanged, denied-and-missing comparisons 906 to 957; 5,851 probes to 6,155, leaks 0, the suite passed; sha256 de0f12d5ce93b222c8af2ac4b5bd70d73018496ab1cf984bfc2ed0cfa4c2cb4d, MANIFEST commit 01a2dfe5.

**Consequence.** The register and the results page cite the new bytes.
