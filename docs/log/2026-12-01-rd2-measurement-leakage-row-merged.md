---
date: 2026-12-01
author: claude-agent
type: measurement
card: RD2
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/results/MANIFEST.md
  - uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json
supersedes: docs/log/2026-12-01-rd2-measurement-leakage-row.md
---

**What.** The unregistered proof-of-concept row `research/results/h1-leakage.json` regenerated once on RD2 with main through #183 merged (card E8.8's approval routes and tools), and the HTTP suite now comparing `approve` and `refuse` under a hidden id and a never-held one. A proof of concept on a fixture workspace with no model, never a hypothesis result.

**Why.** E8.8 moved the row on main (sha256 96b75578..., 3,116 probes); RD2's closed gaps had to be shown on its new surfaces too.

**Result.** Probes 3,116, leaks 0, suite passed. HTTP: 530 compared (428 plus 102 approve and refuse pairs, all alike), alike 436, characterised only write 47 and checkWrite 47 (main: explain 4 and read 4 too). MCP: 259 compared, all alike (main: memory_explain 4 differ). New sha256 eb9614c58f5c55d77c491af65f5a14b04f3ce35cc85ab9cc20c4ce855316806d, MANIFEST commit 05896810.

**Consequence.** `make results-register` and `make results-page` rerun.
