---
date: 2026-12-01
author: claude-agent
type: decision
card: E9.14
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/audit/dsse.ts
  - packages/core/src/audit/report.ts
  - packages/cli/src/signing.ts
supersedes: none
---

**What.** The receipt reuses E9.15's DSSE envelope and in-toto Statement, the CLI's Ed25519 signer and check, and `headAt`, exported from `audit/report.ts`.

**Why.** The task says to reuse the audit report's signing and verification, not write a second one.

**Result.** `signEnvelope`, `parseEnvelope`, `envelopeSignedBy` and `payloadBytes` sign and check the receipt; `checkpointSigner`, `publicKeyText` and `signatureCheck` hold the key. The only change to E9.15's files is one `export`. A trusted key set is a loop over the one-key check.

**Consequence.** Nothing.
