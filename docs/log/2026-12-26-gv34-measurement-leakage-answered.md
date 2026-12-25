---
date: 2026-12-26
author: claude-orchestrator
type: measurement
card: GV34
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/configs/leakage.json
  - research/scripts/leakage.py
  - packages/server/test/leakage.test.ts
supersedes: docs/log/2026-12-25-gv34-measurement-leakage.md
---

**What.** h1-leakage rerun after the first review. The earlier entry's four audience probes were three refusals and one that named the asker alone. Now five: four are answered 200 (one naming dana, one sam and fred, one dana over every canary id, one the asker alone, which records no audience) and one, an id no one holds, is refused 400. Each is sent twice, before and after the actor names any id, so five add ten per actor, as four added eight. HTTP probes 4,622 to 4,662 for the probe actors and 1,198 to 1,208 for the others since card GV10; totals 9,922 to 9,962; leaks 0 on every surface. New sha256 f3ade0f1.

**Why.** The review: a refusal shows nothing about a resolved audience.

**Result.** No leak with a resolved audience.

**Consequence.** The MANIFEST hash, the register and the results page follow.
