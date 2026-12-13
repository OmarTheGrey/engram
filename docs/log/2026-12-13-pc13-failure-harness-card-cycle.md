---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: PC13
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/tasks/PC14.md
  - docs/tasks/PC15.md
  - docs/tasks/PC16.md
  - docs/tasks/PC19.md
  - docs/roadmap.md
supersedes: none
---

**What.** Cards PC14, PC15 and PC16 depended on card PC19, and card PC19 on them.

**Why.** The caps were written into the harness cards' steps as though they came first.

**Result.** The cycle is cut: each harness card builds its configs with its own count and cost output; card PC19 depends on them and on card PC18 and writes the paid window's caps last.

**Consequence.** The roadmap's rows say the same.
