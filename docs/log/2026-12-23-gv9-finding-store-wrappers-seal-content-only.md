---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV9
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/adapters/src/sealing.ts
  - packages/adapters/src/mem0/sealed.ts
  - packages/core/src/crypto/sealed.ts
supersedes: none
---

**What.** The review's Letta probe: under shred, a version 2 item labelled `sensitive` and `cardiology`, written by `person:alice` through `sealLettaAdapter` and then offboarded, left its content unopenable but its frontmatter (`scope`, `owner`, `sensitivity: sensitive`, `category: cardiology`, `schema_version: 2`) in clear in `git cat-file --batch-all-objects`. The same held for the files folder and for Mem0's metadata and SQLite files, whose wrapper headers listed ids, times, provenance ref and hash as what stays in clear and left out the label.

**Why.** The three store wrappers share one helper (`sealing.ts`) over core's `sealForStore`, which sealed only `content`.

**Result.** Reproduced by three adapter tests before the fix; after it, no label, category or version 2 is in any store's bytes, and the four wrapper headers say so.

**Consequence.** No surface opens Mem0 under shred, so Mem0 was a documentation point; it is fixed with the others by the same helper.
