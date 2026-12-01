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
  - packages/core/test/unit/plane/bypass-corpus.test.ts
  - "make test-one T=packages/core/test/unit/plane/bypass.test.ts"
supersedes: none
---

**What.** `SECRET_NAME`, the redactor's name rule that bypass reasons and the recorder's scrub (through `isSecretName`) share, matches a name's words, not its substrings: `max_tokens=100`, `keyword=x`, `MONKEY=y` and `AUTHOR=jane` keep their values; `API_KEY`, `authToken`, `APIKey`, `NGROK_AUTHTOKEN` and `PGPASSWORD` still lose theirs.

**Why.** Backlog row "Secret-name over-match": the substring rule took any name holding KEY, TOKEN or AUTH.

**Result.** 317 tests pass in `bypass.test.ts`, `bypass-corpus.test.ts` and `test/unit/distill`. One corpus row changed on purpose (its comment says so); one D1 scrub test now names its secret list `keys`, not `tokens`. Every name the new rule takes the old one took too, so it only redacts less. Card D2's and D3's fixture runs replay from their cassettes with no miss.

**Consequence.** Bypass reasons keep counts and ordinary words.
