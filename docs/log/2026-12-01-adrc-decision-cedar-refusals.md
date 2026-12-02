---
date: 2026-12-01
author: claude-agent
type: decision
card: ADRC
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0041-cedar-export-for-analysis.md
  - packages/core/src/policy/cedar.ts
  - docs/decisions/consistency.md
supersedes: none
---

**What.** ADR 0041 gains an amendment (AM3) recording what the export refuses (content guards and trust options on, a consent opt-out, `grants.expiry_cap: on`, an unbuilt option) and exports as if absent, that card E2.18 built the analysis, and that the twin and knowledge profiles are not exportable.

**Why.** Pairs C3, C4, C6 and C7: ADRs 0052 and 0053 cite ADR 0041 for a rule and a list its text does not hold, and ADRs 0039 and 0040 say nothing of the export.

**Result.** Each refusal was decided by the card that added its option; the amendment records them as `refuseUntranslatable` implements them.

**Consequence.** ADRs 0052 and 0053's citations now point at text that exists.
