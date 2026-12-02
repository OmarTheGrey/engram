---
date: 2026-12-01
author: claude-agent
type: decision
card: OKP
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/crypto/rotate.ts
supersedes: none
---

**What.** A rotation rewraps wrapped digest keys only; a digest key held unwrapped stays unwrapped, and the command says so.

**Why.** Wrapping it would make every surface without the key fail on a log that never shredded; the card left it out of scope.

**Result.** A log opened first under shred keeps its digest key wrapped from the start.

**Consequence.** A later card may offer wrapping it.
