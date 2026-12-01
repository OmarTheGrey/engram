---
date: 2026-12-01
author: claude-agent
type: change
card: X23
chapter: limitations
pillar: research
hypothesis: H4
evidence:
  - research/configs/h4-request-identity.json
  - docs/decisions/0035-store-independence-is-a-design-property.md
  - research/results/h4-request-identity.json
supersedes: none
---

**What.** After merging card PC4, every X23 text that called the check a proof now calls it a measurement with no model called. That covers the result's first limit, the script's docstring, the module header and the register note. README and the positioning no longer say the check is not built. ADR 0035 gains a dated amendment recording that the check landed.

**Why.** PC4's amendment to ADR 0035 reads the check, under ADR 0054's tiers, as a measurement, not a proof. The claims ledger's sources for `h4-stores` (README, positioning) still described it as unbuilt.

**Result.** The row moved only through its limits text, from sha256 abaf7bb7 to f4eb03c7, committed at 9d3afeb9. Every row of the comparison is unchanged: rows_sha256 700f0a3e. `make lint-docs` and `make claims-ledger CHECK=1` pass.

**Consequence.** None beyond the MANIFEST row's new sha256.
