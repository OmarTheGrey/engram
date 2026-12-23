---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV9
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/crypto/sealed.ts
  - packages/adapters/test/letta/sealed.test.ts
  - packages/adapters/test/files/sealed.test.ts
  - packages/adapters/test/mem0/sealed.test.ts
supersedes: none
---

**What.** Under shred, a labelled item's `sensitivity` and `category` stayed in clear in a sealing store's records: the files adapter's frontmatter, Letta's item file and every git object, and Mem0's metadata. After the offboarding, Letta's history still held the label, while the report said that history held the erased versions sealed, and that earlier copies of the label were reached only by the live log's redaction.

**Why.** The second fix pass corrected the log and its texts but did not follow the label into the stores: the store wrappers seal the content only, and no test wrote a labelled item through a sealed store.

**Result.** Found by the third independent review's probe. Three adapter tests (files, Letta, Mem0) failed first, commit 45d328fda.

**Consequence.** Fixed by sealing the label with the content in stores (decision entry of today); a new item field is followed into every place an item is written.
