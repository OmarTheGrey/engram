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
  - scripts/check-claims.ts
  - fixtures/ci/claims-phrasings.json
  - research/tests/test_claims_ledger.py
  - scripts/test/check-claims.test.ts
  - README.md
  - docs/decisions/0035-store-independence-is-a-design-property.md
supersedes: none
---

**What.** The verification of card PC4's fix pass left seven notes, N1 to N7, all now addressed.

**Why.** The phrasing check missed thirteen fresh overclaims and refused eleven legitimate sentences; two rules had no behavioural test; README.md and ADR 0035's amendment said less than the ledger.

**Result.** Classes widened, not single sentences: comparative significance, support verbs, a pilot that proves or confirms, sameness across models, stores and harnesses, impossibility, uniqueness. A condition (if, unless, whether) now cancels a hit as a negation does; guards spare a decision rule, a phrase shown to a reader and a time first. 27 shared cases, 71 in all; tests for the tier order and for a heading or table row followed by a line. README.md names four adapters. ADR 0035's amendment says the decision stands and how its wording reads under ADR 0054.

**Consequence.** None beyond the check's.
