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
  - packages/core/test/unit/plane/bypass.test.ts
  - packages/core/test/unit/distill/scrub.test.ts
  - "make test-one T=packages/core/test/unit/plane/bypass.test.ts"
supersedes: docs/log/2026-12-01-e2-16-review-secret-name-words.md
---

**What.** `isSecretWordName` reads the stems in the lower-cased whole name (verification finding N1). The superseded entry claimed coverage was lost "only on the named over-matches"; a stem split by case was lost too.

**Why.** Under the earlier fix, `passWord=`, `PassWd=`, `APIKEYvalue`, `KEYid`, `TOKENid` and `SECRETvalue` kept their values in bypass reasons, which are permanent, chained event text.

**Result.** New tests cover those six names in the bypass reason and in the scrub (as an argument and in text), plus a sweep of 44,160 case forms against main's rule. 323 tests pass in the bypass, corpus and distill files. Mutation: cutting the name into words first fails three tests.

**Consequence.** The rule now differs from main only on `keyword`, `monkey`, `hotkey`, `author`, `authent...`, `tokeniz...` and counted `tokens`.
