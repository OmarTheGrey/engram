---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV6
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - scripts/test/core-determinism-rule.test.ts
  - research/configs/crosswalk.json
  - research/tests/test_crosswalk.py
supersedes: none
---

**What.** At GV6's merge, the core determinism rule's line test is titled by counts ("three in the worker and two in the client") rather than by line numbers, which stay in its assertions. The alternative was to copy the new numbers into the title, the crosswalk config and C44's limits.

**Why.** Under the lead's delegation of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me"). A title holding line numbers ties a MANIFEST row to every edit of the Postgres transport; GV6's edit broke `research/tests/test_crosswalk.py` that way. The assertions still pin each line.

**Result.** One rename in the test, the crosswalk config and its row (measurement entry of the same date).

**Consequence.** No later card edits the crosswalk for a moved Date.now line.
