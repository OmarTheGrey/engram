---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW61
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/content-hash.ts
  - packages/core/test/unit/plane/noop-write-kind.test.ts
supersedes: none
---

**What.** The review found that one punctuation mark made new content: the agent's sentence without its final period, or with a comma added, was recorded `user`.

**Why.** The first floor compared the merging form, which folds case, width and spacing but keeps punctuation.

**Result.** The words form reads punctuation as space (decision entry of the same day); both cases now stay `model`, pinned in the acceptance test and the property's texts.

**Consequence.** What still makes new words: a letter, digit or symbol changed, added or removed, word order, word breaks.
