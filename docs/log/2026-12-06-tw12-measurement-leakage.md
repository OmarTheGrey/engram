---
date: 2026-12-06
author: claude-orchestrator
type: measurement
card: TW12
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
supersedes: docs/log/2026-12-05-tw40-measurement-leakage-fix-pass.md
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun on card TW12's code (commit aad69ac6, over main at 29e8f5db with card TW2 in): the HTTP suite probes `POST /twin/grants` (a plan of every facet, and an act naming each canary id and the never-held id), the CLI and TUI suites `engram grants --facet` (a plan of every facet, and a code no plan has). A proof of concept on fixtures, never a hypothesis result.

**Why.** The suites hold every route and command to a probe.

**Result.** Against main's row (4,555 probes, sha256 6b56d6ca...): HTTP 1,727 to 1,855, CLI 1,128 to 1,208, TUI 1,132 to 1,212, MCP 520 and pi 48 unchanged, 4,843 in all; denied-and-missing comparisons 746 to 797, all 51 new alike; parity 20 operations, all the same; leaks 0, suite passed; sha256 1d695a56a481544e14b3bb08b5af7cbf274f2a2cc539ce1bb85b7cbe02ab5a5a, MANIFEST commit aad69ac6.

**Consequence.** The register and the results page cite the new bytes.
