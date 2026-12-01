---
date: 2026-12-01
author: claude-agent
type: decision
card: E2.16
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane.ts
  - packages/core/src/plane/commit.ts
  - packages/core/test/unit/plane/adopt-digest.test.ts
supersedes: none
---

**What.** The key is an optional `PlaneDeps.digestKey` of at least 16 bytes; with it, every adoption event's note is keyed (`hmac-sha256:`), the allowed ones too; without it the note stays the plain sha256; a note under another key is not matched, so a key change gates each denied record once more.

**Why.** Core draws no randomness and has no store for a secret, so the key is injected; a stable key is needed across processes, or every adoption would re-gate. One note form per adoption keeps the "same bytes, same note" rule in one place (an allow's item is in the log anyway). Matching legacy notes too would double the check for a one-time cost of one event per denied record.

**Result.** No caller injects a key, so no event any registered row or fixture holds changes.

**Consequence.** Until an opener injects a key, the gap stays open on the surfaces (finding entry).
