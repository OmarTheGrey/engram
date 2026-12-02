---
date: 2026-12-02
author: claude-agent
type: decision
card: OKP
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/erase.ts
  - packages/server/src/workspace.ts
supersedes: none
---

**What.** Verify-receipt rereads a files or Letta store in its sealing wrapper when the policy shreds or a key is named, on its read-only handle, which opens sealed records when the key is loaded and seals nothing.

**Why.** The receipt states per store whether Engram sealed it; read raw, a store the opener wrapped is not marked sealing and the `targets` check failed.

**Result.** The wrapper comes from the opener's table, so the verifier and the surfaces agree on which stores seal.

**Consequence.** Nothing.
