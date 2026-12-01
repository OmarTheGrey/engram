---
date: 2026-12-01
author: claude-agent
type: decision
card: E2.16
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/0039-content-guards-at-the-write-gate.md
  - packages/core/src/crypto/digest-key.ts
  - packages/core/src/db/migrate.ts
supersedes: docs/log/2026-12-01-e2-16-decision-digest-key.md
---

**What.** The key lives in the log, one per log, made by the opener and inserted only if absent, as the chain's genesis is. The keyring keeps every earlier key, and a plain note still matches. The key goes wrapped under ADR 0051's provider when one is given. The rule is recorded as a dated amendment of ADR 0039, not a new ADR.

**Why.** A key file fails for Postgres and for two hosts over one `--db`. Without legacy matching, adding the key would gate every denied record of every log once more; the cost is one hash per listed record. Migration 8 is a side table like E8.12's and E9.11's (migrations 6 and 7): no `schema.ts` edit, no `schema_version` bump, so not a rule 5 schema change.

**Result.** No research run opens through `openWorkspace`, so no registered row moves.

**Consequence.** Wrapping waits for a surface that configures a key provider.
