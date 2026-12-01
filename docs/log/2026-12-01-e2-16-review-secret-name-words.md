---
date: 2026-12-01
author: claude-agent
type: change
card: E2.16
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/policy/secrets.ts
  - packages/core/src/plane/bypass.ts
  - packages/core/test/unit/plane/bypass.test.ts
  - "make test-one T=packages/core/test/unit/plane/bypass.test.ts"
supersedes: docs/log/2026-12-01-e2-16-secret-name-words.md
---

**What.** The name rule in its fixed form (`isSecretWordName`), which the redactor's named-assignment entry and `isSecretName` share.

**Why.** Review finding E2.16-1. The first form took fewer names than main's rule, so the superseded entry's claim that the old rule's set covered the new one held only one way round.

**Result.** Kept: `max_tokens`, `prompt_tokens`, `tokens_used`, `keyword`, `MONKEY`, `AUTHOR`, `hotkey`, `tokenizer`. Taken: every name main took otherwise, among them `tokens`, `API_TOKENS`, `authorization`, `OAUTH`, `SSHKEY`, `APIKEYID` and `secretsmanager`. 320 tests pass in the bypass, corpus and distill files. Mutation: always treating `tokens` as a count fails four tests.

**Consequence.** Bypass reasons and the scrub lose coverage only on the named over-matches.
