---
date: 2026-12-01
author: claude-agent
type: finding
card: ADRC
chapter: limitations
pillar: plane
hypothesis: H3
evidence:
  - packages/core/src/lint/model.ts
  - docs/decisions/0008-two-tier-lints.md
supersedes: none
---

**What.** With quote grounding on, the model lints send a different request than ADR 0008 fixes.

**Why.** Card L3's amendment says requests are fixed (256 tokens, `{verdict, reason}`); card L9's grounded prompt uses 512 tokens, a quote schema and an outcome `ungrounded`.

**Result.** Off by default and in every registered preset, so no registered run moves.

**Consequence.** An ADR 0008 amendment with card L9's follow-up; question 2 of the second absorb plan stays with the lead.
