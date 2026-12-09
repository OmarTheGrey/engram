---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW62
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/delegation.test.ts
  - docs/decisions/0071-every-person-act-through-the-mcp.md
supersedes: none
---

**What.** Review finding 2: the delegation property generated no import as the person, no key record and no notice seen mark, so decision 11's clause on them was unchecked.

**Why.** A clause no generator reaches is not property-checked.

**Result.** Generator 8 reaches, in a default SQLite run, 195 agent imports, 235 key records, 263 minted key uses, 113 agent seen marks and 86 refused own-key marks (Postgres 41, 51, 58, 17, 26); 1,000 runs pass. Decision 11 is narrowed where the behaviour is wider: the content actor's import as the person is allowed at `model`; the person act exceptions to card TW61's clause are named; invariants 6 to 8 are unchanged.

**Consequence.** Building it found two more gaps (`2026-12-09-tw62-finding-plan-variant-and-import.md`).
