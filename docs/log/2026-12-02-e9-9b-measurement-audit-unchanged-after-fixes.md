---
date: 2026-12-02
author: claude-agent
type: measurement
card: E9.9b
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - research/results/h1-gate-mutation-audit.json
  - research/configs/gate-mutation-audit.json
  - research/results/MANIFEST.md
  - "uv run python research/scripts/gate_mutation_audit.py --config research/configs/gate-mutation-audit.json --out <scratch>"
supersedes: none
---

**What.** The gate mutation audit (MANIFEST row h1-gate-mutation-audit) rerun alone after the review fix pass and main's merge, into a scratch folder, since the plane's refusal text and invariant 2 changed.

**Why.** Card X16's audit runs the invariants on mutated copies of the plane; a new run or a changed reason could move a kill's first line.

**Result.** 32 of 34 mutants killed, survivors I1-status-ignored and I1H-store-delete-skipped, as before; sha256 842da60481d3b9b0cd630179e20ef72b3200fd64a4e7580f794c499477b50107, the MANIFEST's. The working tree's status was unchanged afterwards. No row moves.

**Consequence.** A frozen mutant for the held-item rule is still the next audit card's (`docs/log/2026-12-01-e9-9b-finding-mutant-and-adr-wording.md`).
