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
supersedes: none
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun by its script on card TW17's branch rebased onto `origin/post-dogfood` at 05a54976 (card TW43 in; the same bytes as on 384d9b34), so the HTTP suite also probes `POST /twin/answer/evidence` and `/twin/answer` and a released answer to each probe actor's ask, and the CLI and TUI suites `engram twin answer`. A proof of concept on fixtures, never a hypothesis result.

**Why.** The round's addendum: a route that adds probes regenerates the row by its script.

**Result.** Against the row of card TW16 (ae962cee): HTTP probes 2,499 to 2,631, CLI 1,704 to 1,816, TUI 1,708 to 1,820, MCP 520 and pi 48 unchanged; 6,479 probes to 6,835, leaks 0, the suites passing; HTTP's denied-and-missing comparisons 957 to 1,059, all alike but the pinned 94; parity unchanged. sha256 801840df6f0803d237fa5b1b3535aaf0634a49909ee3d89005bb45a7ec8e953c.

**Consequence.** The register and the results page cite the new bytes.
