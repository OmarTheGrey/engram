---
date: 2026-12-06
author: claude-agent
type: failure
card: TW47
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/policy/identifiers.test.ts
  - "make test-one T=packages/core/test/unit/policy/identifiers.test.ts"
supersedes: none
---

**What.** The first near-miss test, that ordinary numbers are not held, failed on "call 130-421-9851".

**Why.** It scanned with the full rule table, so the guard's existing `pii/phone` row held the phone number; the test meant to check the packs alone.

**Result.** The test now scans with `packRules` of every pack only, and passes; the packs hold none of the near misses.

**Consequence.** Tests of the packs' false holds use the pack rows alone; the full table's behaviour is covered by the gate fixtures.
