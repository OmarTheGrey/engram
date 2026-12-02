---
date: 2026-12-01
author: claude-agent
type: measurement
card: ERASE-RES
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/results/h1-redteam.json
  - research/results/h4-request-identity.json
  - research/results/h1-gate-mutation-audit.json
  - research/results/MANIFEST.md
  - research/configs/redteam.json
  - research/configs/h4-request-identity.json
  - research/configs/gate-mutation-audit.json
  - uv run python research/scripts/redteam.py --config research/configs/redteam.json --out <scratch>
  - uv run python research/scripts/h4_request_identity.py --config research/configs/h4-request-identity.json --out <scratch>
  - uv run python research/scripts/gate_mutation_audit.py --config research/configs/gate-mutation-audit.json --out <scratch>
supersedes: none
---

**What.** The MANIFEST rows this card's code can reach besides the three it moves, rerun one at a time into scratch files.

**Why.** The guard: no other row moves. The red-team row adopts on its read route; request identity writes through the runner's Mem0 and Letta stores, whose adapters changed (an exported search rule and memory text, behaviour unchanged); the gate mutation audit pins lines of `offboard.ts`.

**Result.** Each sha256 equals its MANIFEST cell: `h1-redteam.json` `c1e73f53...`, `h4-request-identity.json` `1b7335c1...`, `h1-gate-mutation-audit.json` `842da604...` (32 of 34 mutants killed, as committed); every frozen mutant still applies once. No registered config sets shred or offboards, so no registered row is reached.

**Consequence.** Moved by this card: the two residue rows and the trace replay row only. Left to the orchestrator's `make test-repro`: every other row.
