---
date: 2026-12-01
author: claude-agent
type: change
card: E2.16
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/crypto/digest-key.ts
  - packages/core/src/db/migrate.ts
  - packages/server/src/workspace.ts
  - packages/cli/src/doctor.ts
  - packages/core/test/unit/crypto/digest-key.test.ts
  - packages/server/test/digest-key.test.ts
  - packages/cli/test/doctor.test.ts
supersedes: docs/log/2026-12-01-e2-16-keyed-note.md
---

**What.** The keyed note reaches the surfaces. The log keeps its digest key in `digest_keys` (migration 8). `openWorkspace` makes it with `randomBytes(32)`, insert-if-absent in one transaction; the pi extension follows it; `engram doctor` reports it. Notes read `hmac-sha256:<id>:<hex>`; earlier keys' and plain notes still match. A keyed log refuses keyless adoption, and a key under 16 bytes is refused at adoption (E2.16-6).

**Why.** Review finding E2.16-2: no surface passed a key, so the card's goal held nowhere.

**Result.** 15 core tests (SQLite and Postgres, a lock race, wrapping, rotation, plain notes kept), 2 server, 2 pi-extension and 2 doctor tests (one on Postgres). Mutation: dropping the plain-note match fails the re-gating test.

**Consequence.** Every surface's adoptions are keyed; research runs keep none.
