---
date: 2026-12-02
author: claude-agent
type: finding
card: README
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - docs/tasks/README.md
supersedes: none
---

**What.** This card's file is `docs/tasks/README.md`, the name its task gave, so GitHub shows it as the readme of `docs/tasks/`.

**Why.** The card id is README, and cards are named `docs/tasks/<id>.md`.

**Result.** Anyone browsing `docs/tasks/` on GitHub sees this card first instead of the list of cards.

**Consequence.** If that is unwanted, the file can be renamed (for example to `docs/tasks/RDM.md`) with its log entries' card field left as is.
