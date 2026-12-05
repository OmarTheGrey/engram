---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW21
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/ingest.ts
  - packages/ingest/src/stage.ts
  - docs/decisions/0049-owner-accepts-in-own-person-scope.md
  - docs/decisions/0063-the-employee-twin.md
supersedes: none
---

**What.** Card TW21 stages each prompt as a semantic candidate with `provenance.ref` `ingest:<batch>/<reader>/sha256:<source hash>#<locator>`, decided by the orchestrating session under the lead's delegation.

**Why.** An owner accepts only a semantic candidate (`ownCandidate`, ADR 0049 decision 2); an episodic row could never be shared. Cards TW24 and TW25 filter by batch and reread the span.

**Result.** The batch is the run's own id; the reader is a plain segment; the hash is the source file's bytes (a ZIP member's own); the locator is the reader's (`line:12`, `entry:e003`, `conversation:<id>/message:<id>`). `parseIngestRef` reads back exactly what `ingestRef` writes, checked on generated parts. Rejected: a span locator on `Provenance`, a schema change.

**Consequence.** The test of the card accepts and grants a staged prompt, which bob then reads.
