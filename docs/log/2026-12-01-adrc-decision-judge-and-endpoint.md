---
date: 2026-12-01
author: claude-agent
type: decision
card: ADRC
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/decisions/0054-systems-thesis-with-pilot-proofs-of-concept.md
  - docs/decisions/0017-cached-metered-seeded-model-calls.md
  - docs/decisions/consistency.md
supersedes: none
---

**What.** ADR 0054 gains an amendment item (AM12) naming ADR 0017's item 13 (LongMemEval's GPT-4o judge "without an exception") and row RV6 (the maker's own endpoint).

**Why.** Pair X8: the pilots' judges are terra, and the lead's "Seed first" answer of 2026-11-26 uses the maker's endpoint only if it honours `seed`; ADR 0017 named neither.

**Result.** Terra holds for the pilots; "Seed first" holds for every run; ADR 0054's "It keeps ADR 0017" means the cache key, metering and seeding.

**Consequence.** Nothing new is decided.
