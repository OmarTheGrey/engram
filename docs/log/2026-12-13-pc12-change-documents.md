---
date: 2026-12-13
author: claude-orchestrator
type: change
card: PC12
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/roadmap.md
  - docs/research/preregistration.md
  - docs/decisions/0054-systems-thesis-with-pilot-proofs-of-concept.md
  - docs/research/evaluation-plan.md
  - docs/tasks/PC12.md
  - AGENTS.md
supersedes: none
---

**What.** The gates, the paid runs' order and the interim runs written into the roadmap ("Phases and gates", a dated block, the five lines of work, the steps only a person can take, the Knowledge dogfood's start commit, the merge into main at gate C), the pre-registration ("Order and dates", the `prereg-interim` conditions, "Interim runs on free endpoints", a version row), ADR 0054's amendment, the evaluation plan's section 8, cards PC5 to PC9, the status lines of 35 Govern cards, and AGENTS.md's Cadence and commands.

**Why.** Card PC12's goal: every document says one thing.

**Result.** `make lint-docs` and the research tests pass; CLAUDE.md equals AGENTS.md.

**Consequence.** Card PC13 registers the arms before `prereg-interim` is tagged; the follow-up pull request writes card PC12's merge commit into the roadmap's dogfood sentence.
