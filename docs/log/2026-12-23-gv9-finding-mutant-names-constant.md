---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV9
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - fixtures/mutants/I3-read-two-events.json
  - research/configs/gate-mutation-audit.json
  - packages/core/src/plane/read.ts
supersedes: none
---

**What.** Mutant I3 of the gate mutation audit (card X16) pastes source text into `read.ts` that names the constant the read event is written with. Card GV9 made that constant `UNLABELLED_VERSION` and left `SCHEMA_VERSION` unimported there, so the mutant as committed would not load, and the audit stops on a module that does not load.

**Why.** A mutant's replacement is code, held to the file it mutates; a rename in that file breaks it without any test failing.

**Result.** The mutant now names `UNLABELLED_VERSION` (still 1, the same event as before). A check run over every mutant found each find string once in its file and no constant its file lacks. The audit itself (row `h1-gate-mutation-audit.json`) was not rerun: Backlog.

**Consequence.** A card renaming code a mutant pastes in edits the mutant in the same pull request.