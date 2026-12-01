---
date: 2026-12-01
author: claude-agent
type: measurement
card: RD2
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - research/results/h1-quint-trace-replay.json
  - research/results/h1-audit-report.json
  - research/results/h3-erasure-residue.json
  - research/results/h1-crosswalk.json
  - research/results/h1-gatemem-reach.json
  - research/configs/quint-trace-replay.json
  - research/configs/audit-report.json
  - research/configs/h3-erasure-residue.json
  - research/configs/crosswalk.json
  - research/configs/h1-gatemem-reach.json
supersedes: docs/log/2026-12-01-rd2-measurement-guard-rows.md
---

**What.** The MANIFEST rows this card's changes could reach, other than the leak row it moves, rerun alone one at a time with `uv run python research/scripts/<name>.py --config research/configs/<config>.json --out research/results/<file>`.

**Why.** The guard: no registered or committed result may move but the one the card names.

**Result.** Each sha256 equals its MANIFEST cell: h1-quint-trace-replay `07be0d26...`, h1-audit-report `d5038406...`, h3-erasure-residue `45b037c2...` (1,466 s), h1-crosswalk `cb41e492...`, h1-gatemem-reach `9607555c...` (466 s). Left to the orchestrator's `make test-repro`: h2-longmemeval-ttl, which reads only the expired, validity and status counts a read is still shown (the read-reason property test holds them equal), and h1-gate-mutation-audit, whose frozen mutants all still apply (`test_gate_mutation_audit.py` passed).

**Consequence.** Only `h1-leakage.json` moves.
