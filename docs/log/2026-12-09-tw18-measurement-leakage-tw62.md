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
  - "uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json"
supersedes: docs/log/2026-12-09-tw18-measurement-leakage-fix-pass.md
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun by its script after card TW18 was rebased onto card TW62 at 7cb32c0c and its hold acts folded into TW62's person acts. A proof of concept on fixtures, never a hypothesis result.

**Why.** The round's addendum: new routes regenerate the row by its script, never by hand.

**Result.** Against the base's row (6e36a004): HTTP probes 4,059 to 4,302, CLI 2,024 to 2,312, TUI 2,028 to 2,316, MCP 552 and pi 48 unchanged; 8,711 probes to 9,530, leaks 0, the suites passing; HTTP's denied-and-missing comparisons 1,744 to 1,915, all alike but the pinned 102. sha256 199a576a to 5d38327aa697c01803dd3abe5f78811a89b1e2351cc422a8a898128eccd6b788. The MANIFEST's commit column waits for a follow-up.

**Consequence.** The register and the results page cite the new bytes.
