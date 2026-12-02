---
date: 2026-12-01
author: claude-agent
type: change
card: E9.14
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
  - packages/core/test/unit/receipt.test.ts
  - make test-one T=packages/core/test/unit/receipt.test.ts
supersedes: none
---

**What.** `packages/core/src/receipt.ts` issues a signed, content-free receipt of one offboarding and verifies it against the log and the stores, answering valid, invalid or unchecked.

**Why.** Card E9.14: Twin's erasure as evidence a third party can check; the card's acceptance is the tamper tests.

**Result.** An in-toto Statement in E9.15's DSSE envelope: the subject as an HMAC under the log's digest key, counts from the offboarding's events, an RFC 6962 root over the chain links it redacted, the shredded key versions, its targets and per target what it cannot prove. Verification stops at the first failing check. 43 tests pass on SQLite and embedded Postgres, among them an edited receipt (signature), a flipped hash in the receipt (record) and in the chain (chain), a swapped key (signature) and a truncated tail (head; chain when the cut reaches the manifest).

**Consequence.** The CLI wraps it; the proof of concept records its cases.
