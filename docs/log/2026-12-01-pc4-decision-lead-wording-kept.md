---
date: 2026-12-01
author: claude-agent
type: decision
card: PC4
chapter: design
pillar: research
hypothesis: H4
evidence:
  - docs/tasks/lead-decisions.md
  - docs/decisions/0035-store-independence-is-a-design-property.md
  - docs/decisions/0054-systems-thesis-with-pilot-proofs-of-concept.md
  - docs/log/2026-12-01-pc4-decision-gate-d-entry-reworded.md
  - research/configs/claims.json
supersedes: none
---

**What.** The restated Gate D entry quotes the lead's answer (item 20) verbatim, store independence as "a design property, proven by a request-identity check", and the evidence tier is stated apart: under ADR 0054, decision 3, that check yields a measurement with no model, and it is not built yet (card X23).

**Why.** The review of card PC4 (finding PC4-8) found that the first restatement put ADR 0054's tier language in place of the lead's words, so the record no longer said what the lead decided. A lead's answer is quoted, never reworded; the tier is the ledger's classification of it.

**Result.** The entry keeps every detail of the original, the lead's wording in quotation marks. ADR 0035 gains a dated amendment saying how its "proven" reads under ADR 0054's tiers. Claim `h4-stores` stays not shown.

**Consequence.** When card X23 lands, `h4-stores` moves to measured model-free.
