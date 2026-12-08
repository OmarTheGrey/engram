---
date: 2026-12-08
author: claude-orchestrator
type: measurement
card: TW14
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
supersedes: docs/log/2026-12-07-tw13-measurement-leakage.md
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun on card TW14's branch, rebased onto `origin/post-dogfood` at a923cb83, so the HTTP suite probes `POST /twin/disclosures` (whole, and for every canary id and the never-held id) and the owner's record on the canary workspace, and the CLI, TUI and parity suites probe `engram twin disclosures`. A proof of concept on fixtures, never a hypothesis result.

**Why.** The card names this row; the plan's rule 2 lets it move where its card says so.

**Result.** Against the base's row (card TW11): HTTP probes 2,287 to 2,355, CLI 1,496 to 1,560, TUI 1,500 to 1,564; 5,851 probes to 6,047, leaks 0; HTTP denied-and-missing comparisons 906 to 957, all 51 new alike; parity operations 21 to 22 per surface, all agreeing; sha256 50b712a9821fa96ad82d2f9f2d57ae114bc5da11ab13f10b0b440ab68daebdeb, MANIFEST commit 90035fa4.

**Consequence.** The register and the results page cite the new bytes. Card TW16 moves the same row; whichever merges second regenerates it by its script.
