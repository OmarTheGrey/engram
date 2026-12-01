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
  - docs/research/claims.md
supersedes: none
---

**What.** Each refused phrasing in `research/configs/claims.json` names the tier it implies and the claims it is about, and is refused while any of those claims sits below that tier; a phrasing implying a confirmatory test is always refused.

**Why.** Card PC4 left the phrasings per tier open. Tied to claims, a phrasing unlocks by itself when a pilot moves its claim. No claim reaches a confirmatory test (ADR 0054), so support or rejection of a hypothesis, significance and a hypothesis stated as a finding are always refused. Decision rules in the log (a hypothesis supported if a p-value falls below a level, an arm that never supports one) are kept out by lookaheads and lookbehinds.

**Result.** 19 phrasings, all refused today, each in the ledger's table with its reason. `scripts/check-claims.ts` runs them in `make lint-docs`; 11 tests pass.

**Consequence.** A new overclaim fails `make lint-docs`.
