---
date: 2026-12-01
author: claude-agent
type: measurement
card: E9.9b
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - research/results/h1-gate-mutation-audit.json
  - research/configs/gate-mutation-audit.json
  - research/configs/consent-gate.json
  - research/configs/drift-fixture.json
  - research/configs/policy-cases.json
  - research/configs/procedure-scan.json
  - research/results/h1-consent-gate.json
  - research/results/h1-drift-fixture.json
  - research/results/h1-policy-cases.json
  - research/results/h5-procedure-scan.json
  - "uv run python research/scripts/gate_mutation_audit.py --config research/configs/gate-mutation-audit.json --out <scratch>"
supersedes: none
---

**What.** No registered byte moves: the MANIFEST rows promotion reaches were rerun one at a time into a scratch folder and match.

**Why.** The card's guard: no registered preset turns the screen on, and no row may move.

**Result.** h1-gate-mutation-audit 842da604 (32 of 34 killed, the same two survivors; no mutant names a changed line), h1-consent-gate 3b0a06f4, h1-drift-fixture 579fa43d, h1-policy-cases 4421fd16 and h5-procedure-scan 0ac54282, each its MANIFEST sha256. No bundled policy or profile sets `injection_screen`; only the redteam and injection-screen rows turn it on, and neither promotes.

**Consequence.** Nothing registered needs an amendment.
