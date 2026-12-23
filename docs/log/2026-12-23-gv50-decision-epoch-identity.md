---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV50
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/principal.ts
  - docs/log/2026-12-23-gv4-finding-review-points-later-card.md
supersedes: none
---

**What.** The snapshot's epoch is its seq and its event's identity, read by the existing key statement, in place of GV4's recorded generation value in `reach_epoch`.

**Why.** The lead's words of 2026-12-23: "do all the unblocked coding cards you just presented and stop whe nyoure done and give me next steps then, innovate and enhance previous parts you may come across and overall strive for making the whole product holistically perfect and achieve it's main goals as best as possible". The identity needs no migration and no write on the append path; a regrown log's event at the same seq has another chain hash (a link over every entry before it) or another id.

**Result.** Accepted under the delegation of 2026-12-03. It replaces the decision recorded in GV4's finding.

**Consequence.** The rebuild limit stays open (its finding).
