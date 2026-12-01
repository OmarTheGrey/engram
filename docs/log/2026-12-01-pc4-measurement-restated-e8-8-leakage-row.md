---
date: 2026-12-01
author: claude-agent
type: measurement
card: E8.8
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/results/MANIFEST.md
  - uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json
  - research/configs/leakage.json
supersedes: docs/log/2026-12-01-e8-8-measurement-leakage-row.md
---

**What.** The unregistered proof-of-concept row `research/results/h1-leakage.json` (card E8.16) moved, because this card adds the three approval routes, commands and tools to the suites it counts. It is a proof of concept on a fixture workspace with no model, never a hypothesis result.

**Why.** E8.16's suites fail on a route, command or tool with neither a probe nor an exemption, and the task asked the parity suite to cover the new operations.

**Result.** Probes 2,636 to 3,116, leaks 0, suite passed; per probe actor 30 more on each surface; MCP denied-and-missing comparisons 157 to 259, alike 153 to 255; parity operations 14 to 17 per surface, all agreeing. The row's sha256 is now 96b7557848dad72a87d699d62303883f164b2047e75ecae703f79453b5fecaad, its commit cell dcc63eac.

**Consequence.** The register and the results page were rebuilt; no other row reads these suites.
