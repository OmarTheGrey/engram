---
date: 2026-12-01
author: claude-agent
type: change
card: E9.13
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/adapters/src/files/sealed.ts
  - packages/adapters/test/files/sealed.test.ts
supersedes: none
---

**What.** The files adapter's sealing wrapper (`sealFilesAdapter`): a person scope's content in the folder only sealed, read, listed and searched opened; marked so offboarding's report states the per-store guarantee.

**Why.** The card's files-adapter wrapper; Mem0 and Letta keep their own copies, so the guarantee is per store.

**Result.** `packages/adapters/test/files/sealed.test.ts`: the conformance suite on the wrapper and four wrapper tests, 43 passed, 7 skipped (capabilities the folder does not claim).

**Consequence.** Only the files store is sealed; the others are named as unsealed in every shredding report.
