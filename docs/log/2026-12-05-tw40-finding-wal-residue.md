---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW40
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/plane/consent-review.test.ts
  - packages/cli/test/consent-erase.test.ts
  - packages/core/src/crypto/sealed.ts
  - packages/core/src/receipt.ts
supersedes: none
---

**What.** The review's F4: a declared topic's words stay in the SQLite write-ahead log after offboarding.

**Why.** The row is deleted, not overwritten; redaction has no key to shred.

**Result.** A probe (topic, carve-out, withdrawn topic) counted each word in the database and its WAL. Redaction: database 0, WAL 3, 3 and 2 after declaring, 4, 4 and 3 after offboarding, 0 after secure_delete, VACUUM and a truncating checkpoint. Shred: 0 throughout, since topic and carve-outs are now sealed under the person scope's data key. Built: the sealing; the deletion report names the residue under redaction; the receipt's cannot-prove account states it when the person declared one; tests: shred leaves the words in no byte, `engram erase --reclaim` likewise, and without `--reclaim` the report and receipt say so.

**Consequence.** Under redaction the words go only with a reclaim; ADR 0052's amendment says so.
