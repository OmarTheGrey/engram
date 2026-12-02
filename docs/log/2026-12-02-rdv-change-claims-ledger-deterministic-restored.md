---
date: 2026-12-02
author: claude-agent
type: change
card: RDV
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/configs/claims.json
  - docs/research/claims.md
  - make claims-ledger CHECK=1
supersedes: docs/log/2026-12-02-rdv-change-claims-ledger-to-new-readme.md
---

**What.** The claims ledger lists README.md where the new README makes a claim and nowhere else, and drops its stale README limit.

**Why.** This PR rewrote the README that the ledger's "claimed in" lists described. The review's m14 found `deterministic` dropped wrongly, since the README says the plane never calls a model.

**Result.** README.md was added to 12 claims: cedar-preset-properties, quint-protocol-simulated, code-follows-model, no-leak-across-surfaces, audit-report, consent-at-the-gate, procedure-scan, distill-pipeline, erasure-receipt, erasure-residue-shred, policy-as-code and deterministic. It was dropped from 10: reach-on-benchmark-data, label-audit-draws, lint-floor, speed (now cited from the results register), cost-estimates, h1-pipeline, h4-stores, governance-tax-measured, dogfood-zero-violations and novelty-conjunction. The `distill-pipeline` limit and the `h4-harness` wording were updated, and so were `invariants-hold` and `tamper-evident-log` (entry `change-review-fixes`). No tier moved. `make claims-ledger CHECK=1`: current.

**Consequence.** The ledger matches the README.
