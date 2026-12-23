---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV5
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/text-index.ts
  - packages/core/test/unit/plane/text-index.test.ts
  - packages/core/test/unit/plane/text-index.golden.json
supersedes: none
---

**What.** The review found that the tokeniser lower-cased before NFKD, so compatibility characters decomposed to capitals: mathematical bold "𝐇𝐞𝐥𝐥𝐨" indexed as "Hello", "㎁" as "nA". FTS5's ascii tokenizer folds ASCII case and Postgres does not, so the backends offered different candidates, and on SQLite an item was offered with no term component, a match left unexplained.

**Why.** The reference tokeniser in the test made the same mistake, so the corpus agreement proved nothing about the order of fold and decomposition, and the vocabulary held no compatibility character.

**Result.** Failing first: those characters added to the corpus and a direct tokeniser case; a new assertion that every offered item carries a term component. The fold now runs after decomposition (and decomposes again after it). The golden file moved with the corpus.

**Consequence.** Both backends hold the same lower-case words.
