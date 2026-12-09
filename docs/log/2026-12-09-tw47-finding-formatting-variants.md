---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW47
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/policy/identifiers.ts
  - packages/core/test/unit/policy/identifiers.test.ts
supersedes: none
---

**What.** The review listed forms the packs did not hold: an Aadhaar or SIN grouped by a no-break space, dotted groups, a CPF plain or spaced, a SIN as nine plain digits, a resident identity number grouped by spaces, and numbers in fullwidth or Arabic-Indic digits.

**Why.** Each row matched ASCII digits and an ASCII space or hyphen only.

**Result.** All closed, 17 held forms and 8 near misses tested: the rows read the fold, where a no-break space is a space; Aadhaar and SIN take a stop, hyphen, space or none, one separator throughout; a CPF plain or spaced is a review-tier row, since a Brazilian mobile number is also eleven digits; a resident identity number takes spaces in a 6-8-4 or 6-4-4-4 grouping. Not held: mixed separators (`2345 6789-0124`). Every row passes the linear-growth admission check.

**Consequence.** More forms held, more ordinary numbers held: see the rates entry.
