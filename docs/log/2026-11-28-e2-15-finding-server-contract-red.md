---
date: 2026-11-28
author: claude-agent
type: finding
card: E2.15
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/test/contract.test.ts
supersedes: none
---

**What.** `simulate: a candidate setting an option nothing builds yet is 400, naming its card` fails on this branch and, by its text, on main: it expects `grants.expiry_cap` refused, which card E2.21 built.

**Why.** Seen in the server project run; the test and options.ts are untouched by this card.

**Result.** Expected 400, got 200. Not fixed here: another package and another card's option.

**Consequence.** For the orchestrator: point the test at an option still in NOT_BUILT_YET, such as `consent`.
