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
  - packages/core/src/policy/secrets.ts
  - docs/research/twin/06-ingestion-and-interop.md
supersedes: none
---

**What.** Card TW21's stage skips a prompt the screen finds holding a secret or personal data, counted by rule kind, rather than pseudonymising third parties' contact details as research finding F6 proposes.

**Why.** A staged row's promise is the person's words verbatim, which card TW25's span check verifies against the cache; a pseudonym edits them. In a single-user session nothing tells the person's own address from a colleague's without an identity configuration, so a pseudonym could hide the person's own words.

**Result.** The screen reuses the content guards' table, whatever the policy turns on, and fails closed on text over the scan limit; scan reports what it would skip. Rejected: pseudonyms per batch; staging and leaving it to the gate under twin.yaml, which turns no guard on.

**Consequence.** Card TW22, where third parties' identifiers are common, may add pseudonyms with an identity configuration.
