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
supersedes: docs/log/2026-12-09-tw18-measurement-leakage.md
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun by its script after card TW18's review fix pass, rebased onto `origin/post-dogfood` at 95f76ee1 (card TW19 in). A proof of concept on fixtures, never a hypothesis result.

**Why.** The round's addendum: new routes regenerate the row by its script, never by hand.

**Result.** Against the base's row (5e154e80): HTTP probes 3,305 to 3,548, CLI 1,956 to 2,244, TUI 1,960 to 2,248, MCP 552 and pi 48 unchanged; 7,821 probes to 8,640, leaks 0, the suites passing; HTTP's denied-and-missing comparisons 1,194 to 1,365, all alike but the pinned 102. sha256 0a94085d to 30d9c2c17a9b02f38de12699d3c4a57d581a2d420e7b3b04a22dd16bbdc39542. The MANIFEST's commit column waits for a follow-up.

**Consequence.** The register and the results page cite the new bytes.
