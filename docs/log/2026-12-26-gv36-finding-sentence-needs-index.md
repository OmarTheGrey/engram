---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV36
chapter: discussion
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/adapters/src/files/index.ts
  - packages/adapters/src/fake/index.ts
  - packages/gateway/test/helpers.ts
supersedes: none
---

**What.** Without the text index, a question asked as a sentence released nothing on the test store.

**Why.** The first run of the acceptance tests asked `when is the release freeze` of two notes about the release freeze.

**Result.** That store's search, like the files store's, wants every word in one item, and no note holds `when`. The plane's own match, used over no store, errs the other way: any word counts, `is` inside `this` included. On the index, which matches whole words and drops common ones, both notes came back.

**Consequence.** Any surface that guards what a person typed to a model needs the index. The tests build their plane as the command does.
