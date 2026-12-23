---
date: 2026-12-23
author: claude-orchestrator
type: measurement
card: GV40
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/configs/leakage.json
  - research/results/MANIFEST.md
  - packages/server/test/leakage.test.ts
  - packages/mcp/test/leakage.test.ts
  - packages/cli/test/parity.test.ts
  - packages/pi-extension/test/parity.test.ts
  - "uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json"
supersedes: docs/log/2026-12-23-gv40-measurement-leakage.md
---

**What.** The leakage row rerun by its script for card GV40's probes: `POST /guard` with every canary id and the never-held one as candidates (twice, the second reversed and capped), `engram guard --candidate` through the CLI and the TUI, and a denied-and-missing pair of the guard over one hidden id.

**Why.** Every route and command holds a probe; the new ones change the counts.

**Result.** 9,770 probes, 0 leaks (was 9,746): the HTTP API's 4,470 (was 4,454), the CLI's 2,348 and the TUI's 2,352 (were 2,344 and 2,348); MCP's condition C7 suite 552 and pi's 48 unchanged. Denied against never-held comparisons 1,970, of which 1,868 alike (were 1,915 and 1,813): every new pair alike. sha256 9d887cf0ca2b7cddacf70bc280f157da63d45d2e15d88d694a29045020154764.

**Consequence.** The register and the results page regenerated; the claims ledger checked with CHECK=1 and unchanged, not regenerated (corrected by card GV52).
