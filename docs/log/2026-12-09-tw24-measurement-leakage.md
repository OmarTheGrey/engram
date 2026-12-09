---
date: 2026-12-09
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
supersedes: docs/log/2026-12-08-tw24-measurement-leakage.md
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun by its script on card TW24's fix pass, after merging `post-dogfood` (cards TW16 and TW43 in): a fourteenth canary staged by an ingest, and the batch probes widened to its batch, its reader and every provenance kind, plus acts naming it.

**Why.** The review found the batch probes could match nothing; the merged routes moved the row too.

**Result.** Against `post-dogfood`'s row (7d0ad0e2): canaries 13 to 14; probes 6,479 to 7,265 (HTTP 2,499 to 3,085, MCP 520 to 552, CLI 1,704 to 1,788, TUI 1,708 to 1,792); denied-and-missing comparisons on HTTP 957 to 1,084; leaks 0; the suite passed. sha256 cdbe0fc14601bd87afa16832589863d2c46114b344b22fa078c375f2859a8350, MANIFEST commit 4fcb25b2.

**Consequence.** The register and the results page cite the new bytes; the merge's squash commit replaces the MANIFEST commit.
