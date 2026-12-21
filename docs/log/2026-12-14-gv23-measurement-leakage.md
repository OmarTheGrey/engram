---
date: 2026-12-14
author: claude-orchestrator
type: measurement
card: GV23
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/configs/leakage.json
  - packages/server/test/leakage.test.ts
  - packages/mcp/test/leakage.test.ts
  - packages/cli/test/parity.test.ts
  - packages/pi-extension/test/parity.test.ts
  - "uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json"
supersedes: docs/log/2026-12-13-gv1-measurement-leakage-suites.md
---

**What.** The leakage row rerun by its script for card GV23's probes: `POST /guard/stats` over the HTTP API (with and without a budget) and `engram guard stats` through the CLI and the TUI (with and without `--slo`).

**Why.** Every route and command holds a probe; the new ones change the counts.

**Result.** 9,746 probes, 0 leaks (was 9,698): the HTTP API's 4,454 (was 4,438), the CLI's 2,344 and the TUI's 2,348 (were 2,328 and 2,332), MCP's condition C7 suite 552 and pi's 48 unchanged. `memory_guard_stats`'s probes run in the agent-profile suite, outside the row. sha256 5623eed1ea54ebeea610aff36b95bc3b5712429bcae0300aa34094097d54de7a; the MANIFEST row names commit 4f2f23308.

**Consequence.** The register, the results page and the claims ledger regenerated.
