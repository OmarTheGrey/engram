---
date: 2026-12-01
author: claude-agent
type: finding
card: E9.13
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/crypto/sealed.ts
supersedes: none
---

**What.** No surface supplies a key provider: the CLI, serve, mcp and the pi package fail at `createPlane` under a shred policy.

**Why.** Out of this card's files.

**Result.** The guarantee is built and measured in core, the files adapter and the bench only.

**Consequence.** A follow-up card: an operator key provider (a key file, or a passphrase with scrypt), wired into the shared opener, and `engram key rotate` over `rewrapDataKeys`.
