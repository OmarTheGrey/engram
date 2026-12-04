---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.20
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tools/local.ts
  - packages/cli/test/tools.test.ts
supersedes: none
---

**What.** Review finding E8.20-6: the test of a key whose file cannot be written never reached the revoke (it was refused before the key was made), and a failing revoke threw its own error alone.

**Why.** The test chose an existing file, which the pre-check refuses first.

**Result.** The test now puts a file where the secret's folder would be, so the key is made, its file fails and it is revoked (its status read back). `keepSecret` says both errors when the revoke fails too, naming the key by id as one that may still be active; tested with failing file operations. A mutant without the revoke fails.

**Consequence.** No key is left usable and unknown.
