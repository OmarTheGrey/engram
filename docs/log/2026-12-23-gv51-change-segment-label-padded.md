---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV51
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/log/segment.ts
  - packages/core/src/log/cut.ts
  - packages/core/src/log/chain.ts
  - packages/core/test/unit/log/segment-label.test.ts
  - packages/core/test/property/segments.test.ts
  - docs/decisions/0038-tamper-evident-log-that-keeps-erasure.md
supersedes: none
---

**What.** A content segment seals a person scope's item's label as one envelope of `{sensitivity, category}`, padded to 128 bytes, under its own associated data (`segmentAad(scope, event, "label")`), at `_sealed_label` in place of both parts. The chain's skeleton leaves that key out, so every leaf is unchanged. The verifier now also requires a person scope's item not yet erased to hold its provenance ref, hash and session entry id, and a committed label, sealed and listed, and fails a level or category in plain, by name.

**Why.** The post-merge check of card GV18: two unpadded envelopes measured 69, 69, 70 and 73 characters for the four levels, so after a shred the length named the level.

**Result.** Shown red first; all five labels now seal to one length; segment, rollup, chain, receipt and schema tests pass on SQLite and embedded Postgres. Pilot-run code edited: chain.ts (no log item holds the key). Registered bytes: no results file holds a segment.

**Consequence.** AGENTS.md's `engram log seal` line says so.
