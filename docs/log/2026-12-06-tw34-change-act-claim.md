---
date: 2026-12-06
author: claude-agent
type: change
card: TW34
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/server/src/auth.ts
  - packages/core/src/log/chain.ts
  - packages/server/test/auth.test.ts
  - packages/core/test/unit/log/attestations.test.ts
  - "make test-one T=packages/server/test/auth.test.ts"
supersedes: none
---

**What.** For card TW34, a verified token's `act` claim is stored in its events' attestation rows (migration 11), chained, and shown by card TW4's view as the issuer's claim.

**Why.** The owner's record could not say "Sam's agent, for Sam" (ADR 0063, decision 6).

**Result.** A token with an `act` acts exactly as one without; a malformed one is recorded as absent; a row with none digests as before (pinned in `chain.test.ts`). Pilot-run code edited: `db/migrate.ts`, `log/chain.ts`, `plane/attestations.ts`, `server/src/auth.ts`, `attest.ts`, `app.ts`, `contract.ts`; also `mcp/src/transports.ts` and `view/src/view.ts`, which the card names by role. MANIFEST rows rerun with `make test-repro`: see `2026-12-08-tw34-measurement-erasure-residue.md` (the leakage row reran to the same sha256).

**Consequence.** Nothing reads `act` to decide; a card that would needs its own ADR.
