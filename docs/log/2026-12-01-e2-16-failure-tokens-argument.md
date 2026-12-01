---
date: 2026-12-01
author: claude-agent
type: failure
card: E2.16
chapter: implementation
pillar: distill
hypothesis: none
evidence:
  - packages/core/test/unit/distill/scrub.test.ts
  - packages/core/test/unit/plane/bypass-corpus.test.ts
supersedes: none
---

**What.** The first word rule failed two existing tests: the bypass corpus row `max_tokens=100 keyword=x MONKEY=y` (expected, the row pinned the over-match) and D1's scrub test "under a secret-named argument the whole value goes", whose argument `tokens: ["shorttok1"]` was no longer taken whole.

**Why.** The first rule counted no plural; a list of keys or secrets is still secret, a count of tokens is not.

**Result.** KEYS, SECRETS and PASSWORDS became words (TOKENS did not); the corpus row was rewritten with a comment; the scrub test's argument became `keys`. 317 tests pass.

**Consequence.** The recorder no longer takes a `tokens` argument whole; the content guard remains the covering control.
