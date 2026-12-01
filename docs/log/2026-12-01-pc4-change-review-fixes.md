---
date: 2026-12-01
author: claude-agent
type: change
card: PC4
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/configs/claims.json
  - research/scripts/claims_ledger.py
  - research/tests/test_claims_ledger.py
  - research/tests/test_consolidate.py
  - scripts/check-claims.ts
  - scripts/test/check-claims.test.ts
  - fixtures/ci/claims-phrasings.json
  - research/configs/results-register.json
  - docs/research/claims.md
supersedes: none
---

**What.** Findings PC4-1 to PC4-13 of the independent review of card PC4, resolved.

**Why.** The review found the proof-of-concept ceiling vacuous, the cost estimates scripted, the proved headlines wider than the proofs, the phrasing check easy to slip past and blind to the register and the log, eleven refusals without a test, and the lead's words changed.

**Result.** Proofs are named per row; the cost claim is scripted; the headlines name the Cedar export modulo grants and the Quint model to depth 4. The check joins wrapped lines, drops negated clauses, and scans the register, the architecture, the plan, the specs and the current log entries. Card X18's note in the register is reworded. A test runs the consolidation over the repository. Each refusal has a test that fails without it. The novelty sentence is a claim. Restated entries keep their card ids.

**Consequence.** None beyond the ledger's.
