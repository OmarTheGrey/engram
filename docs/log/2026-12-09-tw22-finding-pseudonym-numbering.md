---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW22
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/src/redact.ts
  - packages/ingest/src/cache.ts
  - packages/ingest/test/mail.test.ts
supersedes: none
---

**What.** Pseudonyms are numbered per batch, so one paragraph staged in two batches could read `[email-1]` once and `[email-2]` the next time: two dedup keys, staged twice.

**Why.** Each batch starts its own table, and the dedup key was core's hash of the text as staged.

**Result.** The stage's key (`stagedKey`) is core's `dedupKey` over the text with each pseudonym's number taken out (`[email]`), in the plan and in the cache; a text with no pseudonym keeps core's key, so existing caches match. A test stages a mailbox, then again with a table numbering other parties, and stages nothing new.

**Consequence.** Two addresses in one sentence that a later batch swaps read as one key; that loses a staging, never leaks one.
