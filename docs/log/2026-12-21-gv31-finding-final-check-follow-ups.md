---
date: 2026-12-21
author: claude-orchestrator
type: finding
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/audit/report.ts
  - packages/core/src/plane/withheld.ts
  - packages/server/src/disclosure.ts
supersedes: none
---

**What.** The seventh independent check found nothing blocking; three points and two from earlier checks are left for a later card.

**Why.** (1) A viewer's report over a facet withhold cannot be checked once that person is offboarded after its head, since erasure takes the content the facet matched; recording the withheld item ids in the report would close it. (2) The report judges withholds at `issued_at`, not clamped to the head's time as `accessTime` is; it differs only under `--test-clock`. (3) Rebuilt withhold rows read `agent: false`, which no reader uses. (4) The utility victim choice in a readable scope stays a declared channel, since closing it changes a registered decision. (5) `make tui-screens` rewrites the doctor screen with a random digest key id.

**Result.** Recorded; the card merges.

**Consequence.** A later Govern card takes these.
