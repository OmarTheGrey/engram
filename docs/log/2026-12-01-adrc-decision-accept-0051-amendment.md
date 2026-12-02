---
date: 2026-12-01
author: claude-agent
type: decision
card: ADRC
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0051-crypto-shredded-erasure.md
  - docs/decisions/consistency.md
supersedes: none
---

**What.** The orchestrating session accepted, under the lead's delegation, ADR 0051's amendment of 2026-12-01 by card E9.13 (what card E9.13 built and settled: the envelope, the sealed form, sealing in `appendEvent`, offboarding's shred, the files adapter only, the Cedar export's header line, no key provider on the surfaces yet).

**Why.** The amendment was merged with #203 marked "for acceptance under the lead's delegation"; ADR 0051 was itself accepted under that delegation, so its amendment is the orchestrating session's to accept, as card ADRC's question 1 said.

**Result.** ADR 0051 carries a dated acceptance line; `docs/decisions/consistency.md` records it. The amendment changes no decision of ADR 0051.

**Consequence.** The lead may overturn it.
