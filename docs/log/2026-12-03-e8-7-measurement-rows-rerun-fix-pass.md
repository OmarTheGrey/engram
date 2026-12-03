---
date: 2026-12-03
author: claude-agent
type: measurement
card: E8.7
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - research/configs/leakage.json
  - research/configs/gate-mutation-audit.json
  - research/results/h1-leakage.json
  - research/results/h1-gate-mutation-audit.json
  - uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json
  - uv run python research/scripts/gate_mutation_audit.py --config research/configs/gate-mutation-audit.json --out research/results/h1-gate-mutation-audit.json
supersedes: none
---

**What.** The two MANIFEST rows the fix pass could reach, rerun alone after it: h1-leakage (its probes call the changed routes) and h1-gate-mutation-audit (its frozen mutants name lines of plane/write.ts, which gained `plannedWrite`). Proofs of concept on fixtures, never hypothesis results.

**Why.** The guard: no other committed result moves.

**Result.** Both reproduce byte for byte: h1-leakage 12cee950d4b59ed28b87281bd15571fadb11e4bab9460018c9bd9e5b2c95f577, h1-gate-mutation-audit 842da60481d3b9b0cd630179e20ef72b3200fd64a4e7580f794c499477b50107, as in the MANIFEST; every frozen mutant still applies once.

**Consequence.** Nothing else moves; the register is unchanged.
