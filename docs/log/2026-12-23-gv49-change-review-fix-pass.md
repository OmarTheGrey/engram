---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV49
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/log/facet-commit.ts
  - packages/core/src/plane/offboard.ts
  - packages/core/src/audit/report.ts
  - packages/core/src/log/projection-verify.ts
  - packages/server/test/noninterference-kit.ts
  - packages/core/test/unit/plane/digest-refill-once.test.ts
supersedes: none
---

**What.** The review's findings closed. Blocking: `facet_held` removed; an offboarding chains keyed facet commitments in erase events, which rule 3 reads (unjudged items fail counts; judged ones get a note). Also: the projection check reads a lock-free snapshot; a test pins that each item row was last changed by an event naming it alone; the noninterference kit gains a facet-withheld witness; the withholds table read is a finding. Rebased on post-dogfood (GV40, GV47).

**Why.** The independent review of card GV49.

**Result.** Pilot-run code edited: packages/core/src/plane/offboard.ts (a reason clause only for a person who set a facet withhold). Registered bytes: unmoved; the 14 fixture replays, the GateMem bench and the audit-report and leakage rows rerun.

**Consequence.** A served statement no longer tells a facet-withheld item from one never shared.
