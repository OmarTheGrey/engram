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
  - "uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json"
supersedes: none
---

**What.** The leakage row rerun with the probes this card adds: the HTTP suite's policyTest and policyDiff, and the CLI and TUI suite's `policy test` and `policy diff`. A proof of concept on a fixture workspace, never a hypothesis result.

**Why.** A new route or command needs a probe (card E8.16), and the row counts the probes run, so it moves with every card that adds one, as it did for E8.8.

**Result.** Only probe counts moved: 3,116 to 3,164 in all. Each of the four probe actors gains 4 on the HTTP API (928 to 944), the CLI (808 to 824) and the TUI (812 to 828), and the member controls likewise. MCP (520) and pi (48) are unchanged. Leaks 0, suite passed. sha256 9c2ca6856408a492c3fcd9ff088ba19e7d247c5c5fa9462336eebb4ae24cac79, MANIFEST commit a9059930.

**Consequence.** The register and the results page cite the new bytes.
