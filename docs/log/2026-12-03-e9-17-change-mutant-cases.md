---
date: 2026-12-03
author: claude-agent
type: change
card: E9.17
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/dogfood-knowledge.test.ts
  - packages/core/test/property/knowledge-landings.test.ts
  - packages/core/src/oracle.ts
  - packages/core/src/dogfood.ts
supersedes: none
---

**What.** A case for each reading the review's surviving mutants broke (review E917-1): a writer two lineage hops back approving through the report's own history, a teammate whose write was denied approving lawfully, a same-scope rewrite changing only the source, the owner's acceptance at another level, on an active item and on an episodic one, the plane's withdrawal of an adoption, an update moving an active item between teams, the writers of the version before, and each read and grant-change key.

**Why.** Thirteen of the review's seventeen mutants survived the branch's tests; two of its seventeen are equivalent.

**Result.** All 27 mutants run (the review's 15 non-equivalent ones and 12 more, among them reverting the grant-change fix and the `read_ttl` key) are killed by `dogfood-knowledge.test.ts`, the property test and the two twin report tests, each restored by `git checkout`.

**Consequence.** A regression in any of these readings fails a test.
