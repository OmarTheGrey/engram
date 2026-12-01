---
date: 2026-12-01
author: claude-agent
type: decision
card: E9.13
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/crypto/sealed.ts
  - packages/core/src/plane.ts
supersedes: none
---

**What.** A handle seals once `prepareSealing` registers the plane's provider (createPlane, offboard); shred without a provider is refused at `createPlane`.

**Why.** The chain uses the same per-handle registration (keepChain); refusing at construction fails closed before anything is written.

**Result.** No provider: identical behaviour and bytes. A provider under redaction opens only.

**Consequence.** Every surface opening a shred policy fails with the reason until it supplies a provider (finding).
