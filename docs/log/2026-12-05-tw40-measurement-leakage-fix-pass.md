---
date: 2026-12-05
author: claude-orchestrator
type: measurement
card: TW40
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
supersedes: docs/log/2026-12-05-tw40-measurement-leakage.md
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun on the review fix pass's final code (commit 328ea7c8, over main at 01f70437 with cards TW7, TW9 and TW39 in). The HTTP suite now also probes `POST /consent/seen`, and the CLI and TUI suites `engram consent seen`. A proof of concept on fixtures, never a hypothesis result.

**Why.** The card names this row; the earlier entry's bytes were over an older main and are void.

**Result.** Against main's row (4,061 probes, sha256 3cb0d7fe...): HTTP 1,553 to 1,727, CLI 968 to 1,128, TUI 972 to 1,132, member controls up alike; 4,555 probes, leaks 0; sha256 6b56d6ca3140a69185a52b1716a44fc850f81bec2e30c4e132896c587d7d3e26, MANIFEST commit 328ea7c8.

**Consequence.** The register and the results page cite the new bytes.
