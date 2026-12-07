---
date: 2026-12-07
author: claude-orchestrator
type: measurement
card: TW13
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/results/MANIFEST.md
  - research/configs/leakage.json
  - packages/server/test/leakage.test.ts
  - packages/cli/test/parity.test.ts
  - uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json
supersedes: docs/log/2026-12-07-tw8-measurement-leakage.md
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun on card TW13's branch rebased onto main at de9602f8 (cards TW12 and TW8 in) after its review fix pass, so the HTTP suite probes `POST /twin/ask` and the CLI, TUI and parity suites probe `engram twin ask`. A proof of concept on fixtures, never a hypothesis result.

**Why.** The card names this row; the plan's rule 2 lets it move where its card says so.

**Result.** Against main's row (card TW8): HTTP probes 2,079 to 2,143, CLI 1,320 to 1,352, TUI 1,324 to 1,356; 5,291 probes to 5,419, leaks 0; HTTP denied-and-missing comparisons 899 to 906, all 7 new alike; parity operations 20 to 21 per surface, all agreeing; sha256 33fe7f7799e24eea7839c8d6a7c80f96d07e7314708e8d2d6760bb3901f66c6f, MANIFEST commit 99778d3c.

**Consequence.** The register and the results page cite the new bytes.
