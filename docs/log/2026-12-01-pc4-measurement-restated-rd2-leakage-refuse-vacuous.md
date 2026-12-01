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
  - packages/core/src/plane/approvals.ts
  - uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json
  - research/configs/leakage.json
supersedes: docs/log/2026-12-01-rd2-measurement-leakage-refuse-vacuous.md
---

**What.** A correction of the merged row's entry: of the 102 approve and refuse pairs it counts as alike, the 51 `refuse` pairs compare nothing. A proof of concept on a fixture workspace with no model, never a hypothesis result.

**Why.** The leak suites run under the medium preset, which has no approval block, so `Plane.refuse` answers `engram/approval/off` before it looks the id up (`approvals.ts`): every id gets that answer whatever the code does after. So do MCP's `memory_reject` pairs. The 51 `approve` pairs do compare: approval is ADR 0026's review there, and a hidden id answers as a never-held one.

**Result.** Unchanged bytes: sha256 eb9614c58f5c55d77c491af65f5a14b04f3ce35cc85ab9cc20c4ce855316806d, 3,116 probes, 0 leaks; HTTP 530 compared, 436 alike, of which 51 are vacuous. The verification's core probe with an approval route answered alike for held, erased and never-held ids.

**Consequence.** A backlog row asks for a leak-suite run with an approval block.
