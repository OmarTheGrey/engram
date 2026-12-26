---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV57
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/policy/secrets.test.ts
  - packages/core/scripts/admission.ts
  - docs/tasks/GV54.md
supersedes: none
---

**What.** secrets.test.ts refused two hand rules it must admit, each once: rule 38 in card GV57's whole core run at f7e93ffb1, and rule 48 with the file run alone at 12c905c9c on a busy machine.

**Why.** The verdict compares wall-clock timings, so a slowed pass can change it. By reading, not reproduced. Card GV57 changes neither the test nor admission.ts.

**Result.** The file then ran alone three times on each tree, alternating, at 12c905c9c and at 9d95107c7, the merged code: no hand rule was refused in the six runs. Two runs on each tree failed the admission test on its 30 second limit; one on each passed whole. The wrong refusal was therefore never seen on the merged code, in three runs.

**Consequence.** Card GV54, item 10, now names both directions, and its test covers the hand rules. No limit was raised.
