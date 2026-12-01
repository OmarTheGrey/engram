---
date: 2026-12-01
author: claude-agent
type: decision
card: E2.16
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/policy/secrets.ts
  - packages/core/test/unit/plane/bypass.test.ts
  - docs/log/2026-11-21-d1-review-decision-secret-arguments.md
supersedes: docs/log/2026-12-01-e2-16-review-decision-name-rule.md
---

**What.** The stems are looked for in the whole name, lower-cased, as main did. An occurrence is passed over only inside a named non-secret word, or as a `tokens` that the letters before it or another word mark as a count. The name's words serve only to find count words.

**Why.** Verification finding N1. The superseded entry said every name main took is taken. That was not so: cutting a name into words split stems written across a case change (`passWord`, `PassWd`, `APIKEYvalue`, `KEYid`, `TOKENid`, `SECRETvalue`, `tOKEN`), and those kept their values in bypass reasons.

**Result.** A sweep of every case form of the eight stems with five heads and six tails (44,160 names) finds every name main took taken by both the scrub and the bypass reason. D1's review decision still holds.

**Consequence.** Only the named over-matches keep their values.
