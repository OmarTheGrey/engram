---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TW6
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/core/src/plane/origins.ts
  - packages/core/src/twin/profile.ts
  - packages/core/test/unit/plane/read-within.test.ts
  - packages/cli/test/twin-profile.test.ts
  - research/results/MANIFEST.md
  - "make bench BENCH=gatemem"
supersedes: none
---

**What.** Card TW6's review fix pass: `ReadQuery.within`, the profile read narrowed through it, `standingOf` from the log, `omitted` with the read limit's cut, the person's waiting candidates, the interface named for later cards, the profile on the TUI's read screen (T).

**Why.** The independent review's eight items.

**Result.** Pilot-run code edited: `packages/core/src/plane/read.ts`, `read-reason.ts`, `origins.ts` (new), `plane.ts`, `packages/core/src/twin/`. Registered bytes: none moved. With the option absent the read is unchanged: rerun by their scripts, `h1-gatemem-reach` (9607555c), `h1-c4-verdict-agreement` (9335a677), `h1-redteam` (c1e73f53), `h1-crosswalk` (ecd7f3df), `h1-policy-cases` (4421fd16), `h1-consent-gate` (3b0a06f4), `h1-secret-guard` (3a07bb48), `h3-erasure-receipt` (1c595a12), `h1-audit-report` (d5038406), `h1-drift-fixture` (579fa43d) and `h1-gate-mutation-audit` (842da604) match MANIFEST; `make bench BENCH=gatemem` and the b6, l3, d2 and d3 fixture runs make 0 new calls; the C7 snapshot test passes.

**Consequence.** Cards TW7 to TW13 read through `readTwinProfile` and `ReadQuery.within`.
