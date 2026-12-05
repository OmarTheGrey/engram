---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW7
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/README.md
  - docs/tasks/TW7.md
  - packages/core/src/policy/evaluate.ts
supersedes: none
---

**What.** What a grantee of a superseded fact reads, written where people will read it (the card, `packages/core/README.md`'s twin section, `engram write --help`).

**Why.** The review asked that the behaviour be said plainly.

**Result.** A close sets `valid_to` and keeps the fact's grants, and the read filter judges a grant at the read's time and the window at its `valid_at` (`evaluateRead`). So a grantee of the old fact reads nothing of the slot now, and still reads the old value when it reads at a time before the close, through the closed version's own grant. The new fact carries no grant of the old one (ADR 0063, decision 11: no standing share); the keyed write's answer names them under `grants_not_carried`, and the CLI says to grant again.

**Consequence.** Card TW12's grant by facet is how a person shares the new value.
