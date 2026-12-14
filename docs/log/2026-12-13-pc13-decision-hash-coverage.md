---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: PC13
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/research/preregistration.md
  - docs/tasks/PC18.md
supersedes: none
---

**What.** The hash taken at the `prereg-interim` tag covers `research/analysis/`; each arm's own analysis code is fixed by its card before that arm's first interim or paid call, its hash recorded then; every results script writes the sha256 of the analysis code it ran and refuses to run when it differs from the recorded hash unless a deviation entry is named.

**Why.** The orchestrating session's decision on the review, under the lead's words "close all the open questions using your best judgement give nyour knowledge of the project": the freeze held only by text, and the arms' code lands after the tag.

**Result.** Written into the pre-registration, card PC18 (the check for the registered tests) and dated lines in cards PC14, PC15, PC16, GV12, GV14 and GV47.

**Consequence.** Nothing is built here.
