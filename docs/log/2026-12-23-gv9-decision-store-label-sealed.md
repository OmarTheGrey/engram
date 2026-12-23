---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV9
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/crypto/sealed.ts
  - packages/core/src/plane/offboard.ts
  - packages/core/src/receipt.ts
  - docs/decisions/0051-crypto-shredded-erasure.md
  - packages/core/test/unit/crypto/store-label.test.ts
supersedes: none
---

**What.** A sealing store's record of a labelled item seals the label with the content: one envelope of content, `sensitivity`, `category` and `schema_version` under associated data of its own (`storeLabelAad`), and the record names schema version 1. An unlabelled record stays byte for byte as before. The smaller alternative, rewording the report only, is rejected.

**Why.** Under the lead's delegation of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me"). A store keeps no index on the label, so the projection's reason for leaving it unsealed does not apply. A clear version 2 would itself betray a label, so the version is sealed too; separate associated data keeps the two envelope forms apart.

**Result.** The report, the receipt and ADR 0051's amendment say what stays in clear.

**Consequence.** The log keeps the label unsealed (earlier decision).
