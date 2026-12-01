---
date: 2026-12-01
author: claude-agent
type: failure
card: E2.16
chapter: limitations
pillar: distill
hypothesis: none
evidence:
  - packages/core/test/unit/distill/scrub.test.ts
  - docs/log/2026-11-21-d1-review-decision-secret-arguments.md
supersedes: docs/log/2026-12-01-e2-16-failure-tokens-argument.md
---

**What.** The superseded entry was wrong. The first word rule made D1's scrub test fail on `tokens: ["shorttok1"]`, and the card changed that test's input to `keys` so it passed. That hid a regression: the rule no longer took `tokens`, `authorization`, `OAUTH`, `SSHKEY` or `refreshTokens`, so the recorder would have kept those values (review finding E2.16-1).

**Why.** The entry said the content guard covers what the scrub misses. It does not: the guards are off in every preset, and the recorder's post-scrub check reads identifiers, not values.

**Result.** D1's test input is restored exactly, `keys` is an extra case, and a test of the review's eight arguments passes.

**Consequence.** A test that pins a fix is never edited to pass.
