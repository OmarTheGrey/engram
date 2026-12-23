---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV9
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0051-crypto-shredded-erasure.md
  - packages/core/src/plane/offboard.ts
  - packages/core/src/receipt.ts
supersedes: none
---

**What.** Under shred the label stays unsealed and is named as such in the offboarding report, the signed receipt and ADR 0051's amendment of 2026-12-23. Sealing it is rejected for now, not deferred to card GV10.

**Why.** Under the lead's delegation of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me"). The read filter seeks on the label's projection columns (card GV10 partitions the index by level and category), so the items table holds it in clear whatever the event body holds; sealing the body alone would leave the same fact in the table's earlier pages and gain nothing.

**Result.** The texts and ADRs say what copies keep; the live log's redaction still removes the label.

**Consequence.** A sealed label needs a keyed partition index; card GV11's fingerprint store may revisit it.
