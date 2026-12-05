---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW39
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/schema.ts
  - packages/core/src/policy/load.ts
  - packages/core/src/policy/diff.ts
  - docs/tasks/TW20.md
supersedes: none
---

**What.** `purposes` is `{ list, forbid? }`. A purpose matches `^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$`; `list` has at least one; each forbid entry names one purpose and at least one level. The loader refuses a purpose listed twice, a second forbid entry for a purpose, and a forbidden purpose outside `list`. The diff keys forbid entries by purpose.

**Why.** TW20 puts the purpose into the read event's reason, which `readCounts` parses, so one token without spaces keeps it parseable. A forbid entry with no level forbids nothing, and two entries for one purpose would make one rule two, as card E2.19 refused a second approval route. The cross-entry checks cannot live in the schema, so they sit beside E2.19's in the loader.

**Result.** Schema and loader cases in `load-options.test.ts`.

**Consequence.** If TW20's ADR wants another spelling, that is a schema pull request first.
