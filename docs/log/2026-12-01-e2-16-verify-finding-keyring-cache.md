---
date: 2026-12-01
author: claude-agent
type: finding
card: E2.16
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/workspace.ts
  - packages/pi-extension/src/extension.ts
  - packages/core/src/crypto/digest-key.ts
supersedes: none
---

**What.** Verification note N3. `openWorkspace` reads the keyring once per open, and the pi extension caches it once found. After a rotation by another process, a running serve or pi session keeps recording under the key it read, and matches only the keys it read. It gates once more each record the other process denied under the new key.

**Why.** `rotateDigestKey` exists in core but no surface calls it, so nothing rotates today.

**Result.** No effect until a rotation surface lands.

**Consequence.** The card that adds rotation should re-read the keyring when a note names an unknown key id.
