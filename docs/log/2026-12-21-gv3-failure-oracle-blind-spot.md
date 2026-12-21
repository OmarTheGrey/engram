---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: GV3
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/core/test/helpers/projection.ts
  - packages/core/test/unit/plane/indexed-projection.test.ts
supersedes: none
---

**What.** The oracle test could not see a decision the indexed path moved. Its unindexed reads replaced the projection reads only; the logic built on them (the restated match, the budget check's skip, the budget refusal's narrowing) was the new code on both paths. Its during-search grant case passed because the unindexed second look reported every item changed and both paths then ran the same new `current()`.

**Why.** An oracle that shares the code under test confirms that code, whatever it does.

**Result.** The oracle now implements each read with the base's code verbatim, the whole projection fed to the restated match, retention given every item and never skipped; the shortcuts live inside the indexed reads alone. A case for a grant to an item outside the snapshot, and one for a rewrite that grants one, were added.

**Consequence.** Logged as the oracle's blind spot for the thesis's limitations.
