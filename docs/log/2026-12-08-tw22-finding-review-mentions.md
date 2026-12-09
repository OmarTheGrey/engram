---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW22
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/test/redact.test.ts
  - packages/ingest/src/redact.ts
supersedes: none
---

**What.** The review found that a WhatsApp mention of a number (`@201001234567`) and a Telegram handle (`@lee_ops`) in the person's own words passed the redactor and its count, and that one number written two ways got two pseudonyms. Both are fixed: the redactor pseudonymises the two mention forms, and a phone number is keyed by its last nine digits.

**Why.** The guard's `pii` rules match a number with its spaces or prefix, not an `@` mention, and handles are no guard rule.

**Result.** Three new tests pass; the acceptance test is unchanged. Two limits stay and are written in the code: an event with no ORGANIZER reads as the person's own (the acceptance fixture is her own export), and a second stage with `--include-received` stages its external rows again, since the cache never holds another party's words.

**Consequence.** Point the calendar reader at the person's own export.
