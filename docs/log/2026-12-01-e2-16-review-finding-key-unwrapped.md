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
  - docs/decisions/0039-content-guards-at-the-write-gate.md
supersedes: docs/log/2026-12-01-e2-16-finding-no-opener-key.md
---

**What.** Every surface now keys its adoption notes (the superseded entry's gap is closed), with two limits left. First, no surface configures ADR 0051's key provider, so `digest_keys` holds the key unwrapped. It protects against readers of events (the inspector, `engram events`, bundles, audit reports, spans), not against a reader of the database. Second, notes written as a plain sha256 before the key stay confirmable for good, since the log is append-only and chained.

**Why.** Wiring a key provider is card E9.13's ground, not this card's. A plain note cannot be rewritten without breaking the chain.

**Result.** `engram doctor` says which: "held in the log unwrapped", and the count of plain notes left.

**Consequence.** When a surface configures a key provider, `keepLogDigestKey` takes it, and an existing unwrapped key needs a rewrap step that is not yet written.
