---
date: 2026-12-13
author: claude-orchestrator
type: measurement
card: GV1
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/results/MANIFEST.md
  - research/configs/leakage.json
  - packages/server/test/leakage.test.ts
  - packages/mcp/test/leakage-agent-profile.test.ts
  - packages/cli/test/parity.test.ts
  - "uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json"
supersedes: docs/log/2026-12-09-tw18-measurement-leakage-tw62.md
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun by its script after card GV1 added POST /guard, `memory_guard` and `engram guard`, each with its probes. A proof of concept on fixtures, never a hypothesis result; the card names this row as the one that moves.

**Why.** The plan's rule 7 and the card's Guard: a new route regenerates the row by its script, never by hand.

**Result.** Against the row at 5d38327a: HTTP probes 4,302 to 4,438, CLI 2,312 to 2,328, TUI 2,316 to 2,332, MCP 552 and pi 48 unchanged; 9,530 probes to 9,698, leaks 0, the suites passing; the probes reported apart (`other_probes`) rise with them. sha256 5d38327aa697c01803dd3abe5f78811a89b1e2351cc422a8a898128eccd6b788 to 0c1fb9897bc88bc65291c7b49f62963ed3ddce6e8f5db8410d68b980a724bd7b; the MANIFEST's commit column names the card's commit on its branch, b16ace96.

**Consequence.** The register and the results page cite the new bytes; the Govern plan's "9,530 probes" is the row as it stood when the plan was written.
