---
date: 2026-12-01
author: claude-agent
type: finding
card: ADRC
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
  - docs/decisions/0004-provenance-and-source-trust.md
supersedes: none
---

**What.** Card E2.15 changed provenance behaviour that no ADR records.

**Why.** ADR 0004 D4 says the actor's source overwrites the kind; card E2.15 caps every import-sourced write at `import`, keeps a closed item's provenance, and refuses grants on content that held an untrusted kind (`engram/grant/held-untrusted`).

**Result.** None of the three is in `docs/decisions/` or `docs/architecture.md`.

**Consequence.** An ADR 0004 amendment by a follow-up of card E2.15 (backlog, card ADRC section).
