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
  - packages/core/src/crypto/digest-key.ts
supersedes: none
---

**What.** Verification note N4. A log whose digest key is wrapped under a key provider, opened by a surface without that provider, fails the whole open: `keepLogDigestKey` throws `DigestKeyError` inside `open()`. So even `engram events`, which adopts nothing, refuses that log.

**Why.** The opener reads the keyring eagerly when the log opens. It does not wait until an adoption needs it.

**Result.** Safe, since it refuses rather than adopting keyless. Unreachable until a surface configures a key provider.

**Consequence.** When a surface wires a key provider, read the keyring lazily (on the first adoption), so read-only commands still open the log.
