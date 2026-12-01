---
date: 2026-12-01
author: claude-agent
type: decision
card: PC4
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/claims.json
  - scripts/check-claims.ts
  - scripts/test/check-claims.test.ts
  - fixtures/ci/claims-phrasings.json
  - docs/research/claims.md
supersedes: none
---

**What.** Each refused phrasing in `research/configs/claims.json` names the tier it implies and the claims it is about, and is refused while any of those claims sits below that tier; a phrasing implying a confirmatory test is always refused.

**Why.** The card left the phrasings per tier open. Tied to claims, a phrasing unlocks by itself when a pilot moves its claim. No claim reaches a confirmatory test (ADR 0054), so support or rejection of a hypothesis, significance and a hypothesis stated as a finding are always refused. A negation earlier in the clause drops a hit, and a decision rule (supported if) or a quoted caption is kept out by lookarounds.

**Result.** 21 phrasings, all refused today, each in the ledger's table. `fixtures/ci/claims-phrasings.json` pins 44 sentences and 6 tier cases that both implementations must agree on.

**Consequence.** A new overclaim fails `make lint-docs`.
