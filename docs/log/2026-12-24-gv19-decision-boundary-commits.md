---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/snapshot.ts
  - packages/core/src/log/verify.ts
  - docs/decisions/0038-tamper-evident-log-that-keeps-erasure.md
supersedes: none
---

**What.** A cut's boundary carries `projection`, the snapshot payload's digest, and the verifier accepts a boundary with or without it (chain version stays 3). Load checks: bytes, digest, boundary commitment, anchor, stored checkpoint, last event, digest key, tail linked to the head row; the CLI also walks the whole chain unless `--fast`.

**Why.** The card asks for a projection the chain vouches for. A snapshot bound only to a stored root could be replaced with a recomputed sha256; with the digest chained, replacing it means rewriting the chain from the boundary on. Removing the commitment check let a forged payload load (red check).

**Result.** ADR 0038's amendment of 2026-12-24. The lead's instruction of 2026-12-03: "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me".

**Consequence.** GV18's logs still verify.
