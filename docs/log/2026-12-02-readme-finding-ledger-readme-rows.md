---
date: 2026-12-02
author: claude-agent
type: finding
card: README
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/configs/claims.json
  - docs/research/claims.md
supersedes: none
---

**What.** Two parts of the claims ledger now describe the old README.

**Why.** This card rewrote README.md, and the ledger's config was out of its scope.

**Result.** The limit of `distill-pipeline` says "README.md's product section still says drift retirement is not built (stale; cards PC1 and PC9)". The new README says drift retirement is built, opt-in and without a CLI command. The "claimed in" lists that name README.md were written for the old text: `deterministic`, `replayable` and `evaluator-matches-export` are no longer worded in it as they were, while `invariants-hold`, `quint-protocol-bounded` and `event-logged` still are. No test reads those lists.

**Consequence.** On the next pass, the ledger card can drop the stale limit and recheck those lists with `make claims-ledger`.
