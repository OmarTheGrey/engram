---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: TW16
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0053-approval-queue-as-a-projection.md
  - docs/decisions/consistency.md
supersedes: none
---

**What.** The card's Decision is an amendment to ADR 0053 (decisions 2, 3 and 7), written before the code was merged and recorded in `docs/decisions/consistency.md` as rows Q4, Q5, G36, G37, R13, I14 and E10; no new ADR.

**Why.** The card asks for an amendment; the queue stays a projection, a question is a held write, and only the closes and who decides change, for questions only.

**Result.** ADR 0065 gains a short amendment for the eighth act an agent cannot finish alone.

**Consequence.** Card TW18 adds its `released` close on the same pattern.
