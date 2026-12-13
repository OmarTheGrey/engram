---
date: 2026-12-13
author: claude-orchestrator
type: change
card: PC12
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - docs/roadmap.md
supersedes: none
---

**What.** The roadmap names the commit at which card PC12 merged into post-dogfood: `f43e686f8`. It is the Knowledge dogfood's start commit.

**Why.** Card PC12 left a placeholder for it, since a card cannot name its own squash commit. The orchestrating session closed the question on the lead's word of 2026-12-13: "close all the open questions using your best judgement give nyour knowledge of the project".

**Result.** One token replaced in `docs/roadmap.md`. `make lint-docs` passes.

**Consequence.** Members who run the Knowledge dogfood start from this commit. It moves to the guard's path when card GV35 merges. The Twin dogfood is not started, Twin being frozen.
