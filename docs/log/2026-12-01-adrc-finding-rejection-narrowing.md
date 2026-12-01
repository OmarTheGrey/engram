---
date: 2026-12-01
author: claude-agent
type: finding
card: ADRC
chapter: limitations
pillar: distill
hypothesis: H5
evidence:
  - packages/core/src/distill/drift.ts
  - docs/decisions/0011-one-lifecycle-replay-admission.md
  - docs/architecture.md
supersedes: none
---

**What.** A human rejection that narrows a procedure's trigger is not built, and no card owns it.

**Why.** ADR 0011 decides it; `docs/architecture.md` says a rejection retires the procedure instead.

**Result.** No code under `packages/core/src/distill` narrows a trigger.

**Consequence.** A Distill lane card, or an ADR 0011 amendment (backlog, card ADRC section).
