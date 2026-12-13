---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: GV45
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/configs/team-memory-audit.json
  - docs/research/team-memory-audit.md
supersedes: none
---

**What.** In the benchmark's audit the lead's sheet is declared `model-proposed`: a model reader that has not seen the answers proposes each label and each cell's level, and the lead decides each one. The other two members' sheets stay `member`, blind.

**Why.** The lead asked that the session read the label audit and the benchmark's items in the lead's place: "can you do the label audit and the benchmark items as me?" A model's sheet recorded as a member's blind reading would make the registered agreement between people false, so that form was refused. The lead then said: "it's not false i will review them".

**Result.** `research/configs/team-memory-audit.json` declares the kind and the model. The kit keeps the kinds apart in its report, and a model reader never counts towards a rejection.

**Consequence.** The lead's sheet is never called a blind reading. A rejection still needs two members.
