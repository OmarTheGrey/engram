---
date: 2026-12-01
author: claude-agent
type: decision
card: X23
chapter: evaluation
pillar: research
hypothesis: H4
evidence:
  - research/configs/claims.json
  - docs/research/claims.md
  - fixtures/ci/claims-phrasings.json
supersedes: docs/log/2026-12-01-x23-decision-claim-tier.md
---

**What.** The `h4-stores` claim and its evidence are now filed as shown on scripted models. Before, they were filed as measured model-free. BP06 and BP14 are refused again, and the shared phrasing cases are back as card PC4 committed them. The wording in README.md, positioning and ADR 0035's amendment is scripted.

**Why.** The review of X23 (finding F1) applied PC4's rule: where cassettes are read, the lower tier is taken. Every session of the check is a pi session that a scripted model drives end to end from cassettes. The script supplies the content each store holds and the query that selects what reaches the request. Card X19's row was filed scripted for the same reason, and the two must agree.

**Result.** `make claims-ledger` rewrote the ledger. The evidence note gives the reason. The claim now names both mechanisms: C5 reads only its projection, and under C2 to C4 core ranks what each store lists.

**Consequence.** Store independence is shown on scripted models, never described as "measured" or "proved".
