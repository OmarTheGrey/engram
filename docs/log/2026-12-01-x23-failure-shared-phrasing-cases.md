---
date: 2026-12-01
author: claude-agent
type: failure
card: X23
chapter: implementation
pillar: research
hypothesis: H4
evidence:
  - fixtures/ci/claims-phrasings.json
  - research/tests/test_claims_ledger.py
supersedes: none
---

**What.** After `h4-stores` moved to measured model-free, `research/tests/test_claims_ledger.py::test_the_shared_tier_cases_refuse_what_the_shared_file_says` failed in all six cases. The research suite stopped at that failure: 1 failed, 143 passed.

**Why.** Card PC4's shared case file (`fixtures/ci/claims-phrasings.json`) lists the phrasings that each tier case does not refuse, measured against the committed tiers. At the measured tier, BP06 and BP14 (both implying measured model-free) were no longer refused in any case, as the ledger's own text anticipated.

**Result.** BP06 and BP14 were added to every case's `not_refused`. `uv run pytest research`: 897 passed. `scripts/test/check-claims.test.ts`, which reads the same file: 91 passed.

**Consequence.** Any card that raises a claim's tier also updates this shared file. Reverted by the review's finding F1, which put the claim at shown on scripted models (`docs/log/2026-12-01-x23-decision-claim-tier-scripted.md`).
