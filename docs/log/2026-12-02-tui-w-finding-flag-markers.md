---
date: 2026-12-02
author: claude-agent
type: finding
card: TUI-W
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/registry.ts
  - packages/cli/src/tui/screens/form.ts
supersedes: none
---

**What.** Flags still carry `card` markers of merged cards (E8.12, E8.13, E8.15a, E8.8, E9.14 and others), shown as a hint beside a generated form's field.

**Why.** Out of this card's scope (Home); removing them moves many form frames.

**Result.** No command-level marker is left; flag-level ones remain.

**Consequence.** A backlog-sized cleanup for a later card.
