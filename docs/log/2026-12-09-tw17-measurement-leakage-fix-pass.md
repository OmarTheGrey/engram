---
date: 2026-12-09
author: claude-orchestrator
type: measurement
card: TW17
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/results/MANIFEST.md
  - research/configs/leakage.json
  - packages/server/test/leakage.test.ts
  - packages/cli/test/parity.test.ts
  - "uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json"
supersedes: docs/log/2026-12-09-tw17-measurement-leakage.md
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun by its script after card TW17's review fix pass, rebased onto `origin/post-dogfood` at a3f3780d (cards TW22, TW24, TW34 and TW47 in; the same bytes as on b91fd451), so the HTTP suite also probes the asks listing of `POST /twin/answer/evidence`, and the CLI and TUI suites `engram twin answer` with no read id. A proof of concept on fixtures, never a hypothesis result.

**Why.** The round's addendum: a route that adds probes regenerates the row by its script.

**Result.** Against the base's row (ae577742): HTTP probes 3,085 to 3,233, CLI 1,788 to 1,916, TUI 1,792 to 1,920, MCP 552 and pi 48 unchanged; 7,265 probes to 7,669, leaks 0, the suites passing; HTTP's denied-and-missing comparisons 1,084 to 1,194, all alike but the pinned 102; parity unchanged. sha256 127832b6a3f634fbbd79f5d38645e3be1341ff3817f306e6c33d471e4d760552.

**Consequence.** The register and the results page cite the new bytes.
