---
date: 2026-12-01
author: claude-agent
type: change
card: OKP
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/operator-key.ts
  - packages/server/test/operator-key.test.ts
supersedes: none
---

**What.** Added the operator key file and its provider: `engram.operator-key.v1` JSON, a 32-byte key, an id derived from it, AES-256-GCM wraps with a fresh random nonce each, refused in the log's folder, inside a repository, or readable by others on POSIX.

**Why.** ADR 0051's amendment, item 8: no surface supplied a provider, so a shred policy failed closed everywhere.

**Result.** 8 tests on the file and the provider pass, one POSIX-only test skipped on Windows; the place check removed in the loader fails 2 of them.

**Consequence.** The shared opener loads it.
