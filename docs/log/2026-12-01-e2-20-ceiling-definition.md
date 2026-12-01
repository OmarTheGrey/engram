---
date: 2026-12-01
author: claude-agent
type: decision
card: E2.20
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/policy/diff.ts
  - packages/core/test/property/ceiling.test.ts
supersedes: none
---

**What.** A candidate is within a ceiling when no dimension is more open. That means: no write rule or read row where the ceiling has none; sources and may_read subsets; floor no lower; forbidden classes and opt-outs kept; review, expiry_cap, protect_trusted and unattested_floor not dropped; no longer ttl; no weaker guard or scan; no bigger content limit; no fewer confirmations or replay passes; routes kept, approvers not added. Lints and erasure are only diffed.

**Why.** Each dimension is a field the write gate, the read filter or the promotion gate reads, ordered toward admitting more.

**Result.** Sound against the write gate and the read filter. In ceiling.test.ts, 28 dimensions each differ alone, and every opener is flagged. Consent, promotion, budgets and routes are compared structurally. Not complete: an equivalent rewrite may be flagged.

**Consequence.** If wrong, a candidate opening an unlisted dimension passes `policy diff`.
