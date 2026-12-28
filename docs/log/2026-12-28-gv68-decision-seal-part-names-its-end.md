---
date: 2026-12-28
author: claude-orchestrator
type: decision
card: GV68
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/log/segment.ts
  - packages/core/src/log/cut.ts
  - docs/decisions/0038-tamper-evident-log-that-keeps-erasure.md
supersedes: none
---

**What.** Every part of a seal but the last names in its boundary where it ends and the root of its entries. Its file is version 2.

**Why.** A boundary is appended at the head and a segment had to end with it, so a first seal of a long log could only be one file. A rollup's parts needed no new format.

**Result.** The last part, and any seal of one file, is written byte for byte as before. Earlier logs and files verify unchanged. The chain version stays 3.

**Consequence.** A verifier built before the card reports a log sealed in parts as FAILED, and refuses a version 2 file as unknown. ADR 0038 is amended.
