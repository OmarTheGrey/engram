---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV32b
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/portable.ts
  - packages/core/src/plane/governance.ts
  - packages/core/test/unit/subject-access.test.ts
  - packages/server/test/noninterference-kit.ts
supersedes: none
---

**What.** With the timeline fixed, the noninterference property still failed on one route the review had not named: a subject access report's `own_events_elsewhere` counted every membership change the person's process had recorded, so the count told them how many changes of other people there were.

**Why.** The report counts by an event's `actor`, by a rule of its own and not the timeline's. The property found it as soon as its asker was also its workspace's recorder.

**Result.** One function in core, `membershipSubject`, says whose a recorded membership change is; the timeline's predicate and the report both ask it. The report counts such a change for the actor it changed and never for its recorder. A unit test failed first, and the property's governed cases pass in both modes.

**Consequence.** The kit's change earned its place: reading the callers had missed this one.
