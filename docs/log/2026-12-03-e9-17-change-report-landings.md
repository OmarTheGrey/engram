---
date: 2026-12-03
author: claude-agent
type: change
card: E9.17
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/dogfood.ts
  - packages/core/scripts/dogfood-report.ts
  - packages/core/src/oracle.ts
  - packages/core/test/unit/dogfood-knowledge.test.ts
supersedes: none
---

**What.** The dogfood report judges the Knowledge profile's write rules: with its `landings` option, every allowed write, update and promotion is judged by the oracle's new `landingProblem`, a third violation kind `landing` is counted, and every violation is counted by its rule (`violations.by_rule`, eight fixed keys), as format `engram-dogfood-report/5`.

**Why.** The card asks for provenance for org, validity and review for promotion, each tested on a seeded violation. The report judged no write or promotion.

**Result.** Seven seeded logs each give exactly their rule once and the clean and approved logs zero (`make test-one T=packages/core/test/unit/dogfood-knowledge.test.ts`, 28 passed). The script sets the option for every policy but the twin profile. `dogfood-report.test.ts` passes unchanged (`make test-one T=packages/core/test/unit/dogfood-report.test.ts`). Eleven mutants of the new readings are each killed.

**Consequence.** Members run the same script with `--policy packages/pi-package/profiles/knowledge.yaml`. Audit callers (card E9.15) pass no option and are unchanged.
