---
date: 2026-12-01
author: claude-agent
type: change
card: RD2
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/visible.ts
  - packages/core/src/portable.ts
  - packages/cli/test/subject-export.test.ts
  - packages/core/test/counterexamples/refusal-disclosure.test.ts
supersedes: docs/log/2026-11-28-e9-16-finding-successor-in-retire-reason.md
---

**What.** A promotion's retire of its source names the successor only to a viewer who may ask for it by id (ADR 0047): anyone else, the source's owner included, is told `superseded by its promotion to a <class> item in <scope>`, and the promotion event itself is shown with `item_id` null.

**Why.** Card E9.16 found the subject's bundle naming a successor in a scope the subject cannot read.

**Result.** omar's whole timeline names the successor nowhere; the promoter and a member of the target are shown it; the log keeps it. The subject-export test now asserts the id is nowhere in the bundle, and the bundle's note no longer warns of it.

**Consequence.** The bundle, the timeline and the inspector follow one rule in `visible.ts`.
