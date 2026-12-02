---
date: 2026-12-01
author: claude-agent
type: change
card: OKP
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/pi-extension/src/extension.ts
  - packages/pi-extension/test/operator-key.test.ts
  - packages/pi-package/src/extension.ts
supersedes: none
---

**What.** The pi extension takes `keyProvider` and gives it to its plane and to the digest keyring; the pi package passes the provider its opener loaded.

**Why.** The pi package builds its own plane over the opener's handle, which under shred already seals and refuses a plane with another provider.

**Result.** 3 tests pass: a shred session seals the agent's write and reads it back; a shred policy without a provider fails with the reason; under redaction a sealed log opens with the provider and matches nothing without it. Dropping the pass-through fails 2. The whole `@engram/pi-extension` project passes, 267 tests.

**Consequence.** Nothing.
