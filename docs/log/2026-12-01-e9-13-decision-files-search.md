---
date: 2026-12-01
author: claude-agent
type: decision
card: E9.13
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/adapters/src/files/sealed.ts
  - packages/adapters/src/files/index.ts
supersedes: none
---

**What.** The wrapper searches by listing the scopes in the folder's order and matching opened content with the folder's own rule (`matchesFilesQuery`, now exported).

**Why.** Ciphertext matches no term.

**Result.** Tested: a person-scope item is found by its plaintext terms.

**Consequence.** Search over a sealed folder reads every file of the scopes searched, as the folder's search already did.
