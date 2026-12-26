---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV36
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - research/scripts/gateway_ttft.py
  - research/configs/gateway-ttft.json
  - packages/gateway/bench/ttft.ts
  - research/tests/test_gateway_ttft.py
supersedes: none
---

**What.** The gateway's added time to the first token is not measured.

**Why.** The figure is a wall-clock one, and this machine ran other cards' suites all day.

**Result.** The harness was run at two pairs a mode, to check its shape; its times were not kept. The script refuses to write a result from a loaded run, a local upstream, an error or an undecided guard.

**Consequence.** `make gateway-ttft` waits in the backlog for a quiet machine. Until then there is no MANIFEST row and no `measurement` entry, and no document states a figure.
