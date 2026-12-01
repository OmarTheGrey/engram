---
date: 2026-12-01
author: claude-agent
type: change
card: PC4
chapter: implementation
pillar: research
hypothesis: H4
evidence:
  - README.md
  - docs/research/positioning.md
  - research/configs/claims.json
  - "node scripts/check-claims.ts"
supersedes: none
---

**What.** One sentence each in README.md (the novelty claim's condition on stores) and `docs/research/positioning.md` (the differences table, store independence row) now say the request-identity check is to measure store independence, where they said it was to prove it.

**Why.** The phrasing check flagged both under phrasing BP15. The check compares the hash of every model request across adapters on fixtures, with no model: by ADR 0054's tiers that is measured model-free, and a proof is reserved for a solver over a stated domain or a model checker to a stated bound.

**Result.** Before the fix `node scripts/check-claims.ts` reported README.md line 59 and `docs/research/positioning.md` line 66 and exited 1; after it, it exits 0. ADR 0035's own title is left as accepted.

**Consequence.** None beyond the two sentences.
