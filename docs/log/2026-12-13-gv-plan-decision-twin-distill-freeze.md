---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: GOVERN-PLAN
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0072-govern-the-real-time-memory-guardrail.md
  - docs/tasks/govern-plan.md
  - docs/roadmap.md
supersedes: none
---

**What.** Under ADR 0072, decision 15, Twin as a product and Distill take no new cards, and their cards not yet started take no new work.

**Why.** A supervisor asked more than once for a deeper scope and a niche; spreading the team over three products answers neither. The plan's section 13 keeps what is governance and drops what is product.

**Result.** Their code, tests and invariants stay and keep running. The delegation invariant, erasure and the keys stay in work. Model-based lints stay in the runner, and the labeller of card GV12 reuses their machinery. Card GV10 builds the `purposes.list` and `purposes.reach` options card TW39 added for card TW20; `purposes.forbid` stays card TW20's. The roadmap's Twin and Distill rows are left as they stand.

**Consequence.** The lead may overturn it, and the frozen cards then resume as written.
