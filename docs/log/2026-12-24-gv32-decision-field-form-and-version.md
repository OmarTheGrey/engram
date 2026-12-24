---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV32
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/schema.ts
  - packages/core/src/audit/ropa.ts
  - packages/core/src/log/chain.ts
  - docs/decisions/0002-schema-and-generated-contracts.md
supersedes: none
---

**What.** `policy_sha256` is bare lowercase hex, the form `policySha256` gives receipts and audit reports, not `sha256:<hex>` as provenance hashes are. It is a hashed part of the chain's skeleton, not a committed one, and redaction keeps it. Only an event naming it is version 3 (`eventVersion`); every other record keeps its version. An item at version 3 parses, as an unlabelled item at 2 does.

**Why.** One spelling of a policy's hash across the log, the receipt and the report lets an auditor compare them as strings. A policy hash names no person, so nothing in it needs erasing; committing it would only weaken edit detection. The lowest version rule (card GV9) keeps every stored byte, cassette key and results row as it was.

**Result.** schema-v3.test.ts: a changed, removed or added `policy_sha256` breaks the chain; shred and an offboarding keep it.

**Consequence.** Card GV32b writes it from `policySha256`.
