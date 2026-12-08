---
date: 2026-12-08
author: claude-orchestrator
type: measurement
card: TW16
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
supersedes: none
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun by its script on card TW16's branch rebased onto `origin/post-dogfood` at 7cfbb73a (cards TW46, TW23, TW25, TW15 and TW10 in; the same bytes as on ce2a4f4a before card TW10), so the HTTP suite probes `POST /twin/ask-person`, `/twin/asks` and `/approvals/answer`, and the CLI and TUI suites probe `engram twin ask-person`, `twin asks` and `review answer`. A proof of concept on fixtures, never a hypothesis result.

**Why.** The card names this row; the plan's rule 2 lets it move where its card says so.

**Result.** HTTP probes 2,287 to 2,431, CLI 1,496 to 1,640, TUI 1,500 to 1,644, MCP and pi unchanged; 5,851 probes to 6,283, leaks 0; the denied-and-missing comparisons and the parity operations unchanged. sha256 ec1210126561ee40e982f596cf48557fffff041e5e8b0669d09c65d804437e7a, MANIFEST commit bc9306aa.

**Consequence.** Card TW14's probes, built beside, move the row again; whichever merges second reruns it by the script.
