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
supersedes: docs/log/2026-12-06-tw12-measurement-leakage.md
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun on card TW13's branch rebased onto main at 5b61c263 (card TW12 in) after its review fix pass, so the HTTP suite probes `POST /twin/ask` and the CLI, TUI and parity suites probe `engram twin ask`. A proof of concept on fixtures, never a hypothesis result.

**Why.** The card names this row; the plan's rule 2 lets it move where its card says so.

**Result.** Against main's row (card TW12): HTTP probes 1,855 to 1,919, CLI 1,208 to 1,240, TUI 1,212 to 1,244; 4,843 probes to 4,971, leaks 0; HTTP denied-and-missing comparisons 797 to 804, all 7 new alike; parity operations 20 to 21 per surface, all agreeing; sha256 9dee4ab296eaca0873510df12c0faa22bb3a2aba7b5cfbd1aa1e31508f036ba6, MANIFEST commit e54c2eb3.

**Consequence.** The register and the results page cite the new bytes.
