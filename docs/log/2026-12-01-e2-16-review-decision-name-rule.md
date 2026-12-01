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
  - packages/core/test/unit/distill/scrub.test.ts
  - docs/log/2026-11-21-d1-review-decision-secret-arguments.md
supersedes: docs/log/2026-12-01-e2-16-decision-name-words.md
---

**What.** The name rule drops named over-matches only. Main's substring rule finds the candidates; a candidate is a secret's unless every stem it holds sits in a known non-secret word (`keyword`, `monkey`, `hotkey`, `author`, `authent...`, `tokeniz...`) or is `tokens` beside a count word (`max`, `prompt`, `input`, `used`, ...). `authorization` always counts. A kept name whose value holds a candidate's assignment loses it whole.

**Why.** Review finding E2.16-1: the first word rule missed `tokens`, `authorization`, `OAUTH`, `SSHKEY` and more, reopening the leak D1's review decision closed. A missed secret costs more than a kept count.

**Result.** A test sweeps names built from 9 heads, 19 stems in several cases and 8 tails: every one main took is taken. D1's test input is restored exactly.

**Consequence.** Only `max_tokens`-like counts and the listed words keep their values.
