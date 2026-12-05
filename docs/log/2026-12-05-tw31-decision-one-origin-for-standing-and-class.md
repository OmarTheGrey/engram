---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW31
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/origins.ts
  - packages/core/src/twin/profile.ts
  - packages/core/test/unit/portable.test.ts
  - docs/decisions/0063-the-employee-twin.md
supersedes: docs/log/2026-12-05-tw31-decision-adopted-class-and-maker.md
---

**What.** The profile's standing and the export's class are one function of the log, `classOf(kind, contentOrigin(...))`; `standingOf` maps it (confirmed is provided or observed). The class `adopted` stands. Three choices, by the builder under the review's instruction: the person's import actor is the person; a promotion by someone else keeps its source's maker; `observed` needs the person's own run, so another principal's `document` or `tool` write is `external`.

**Why.** The log records `import:<person>` as acting for the person and a promotion as a copy naming its source in lineage; ADR 0063 decision 4 makes `tool` a statistic over the person's own records. The earlier rule, observed whoever recorded, would have called a colleague's tool write confirmed in the profile.

**Result.** Card TW6's code on main changed: `originOf` and `itemOrigins` now call `contentOrigin`; `standingOf` reads `classOf`. Its tests pass.

**Consequence.** ADR 0063's amendment restated.
