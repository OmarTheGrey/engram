---
date: 2026-12-01
author: claude-agent
type: measurement
card: E2.20
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/results/MANIFEST.md
  - research/configs/leakage.json
  - "uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json"
supersedes: none
---

**What.** The leakage row rerun with this card's probes (policyTest, policyDiff; `policy test`, `policy diff`). A proof of concept on a fixture workspace, never a hypothesis result.

**Why.** A new route or command needs a probe (card E8.16), and the row counts the probes run, so it moves with every card that adds one.

**Result.** Only probe counts moved: 3,116 to 3,164 in all. Each of the four probe actors gains 4 on the HTTP API (928 to 944), the CLI (808 to 824) and the TUI (812 to 828), and the member controls likewise. MCP (520) and pi (48) are unchanged. Leaks 0, suite passed. Rerun after merging main, where card RD2 (#185) had moved the row: sha256 414af1db936c712961fec9c2847d8bff15b27ac53bada463be98188066e064fa, MANIFEST commit 200c4bd9 (the merge), apart from main's row by these counts only.

**Consequence.** The register and the results page cite the new bytes.
