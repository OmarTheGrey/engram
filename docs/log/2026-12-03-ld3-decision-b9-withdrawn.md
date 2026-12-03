---
date: 2026-12-03
author: claude-agent
type: decision
card: LD3
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/tasks/B9.md
  - packages/bench/PINS.md
  - docs/decisions/0035-store-independence-is-a-design-property.md
  - docs/roadmap.md
supersedes: none
---

**What.** Card B9, MemoryAgentBench's forgetting split, is withdrawn from this thesis: decision 4 of card LD3, the orchestrating session's, under the lead's instruction of 2026-12-03, "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me".

**Why.** No hypothesis runs on MemoryAgentBench since item 24 (ADR 0035), and a rescoped split would be a new analysis outside the pre-registration.

**Result.** The card's status and the roadmap row read withdrawn; the kill list's first item is cut. The pin in `packages/bench/PINS.md` stays, its note updated; removing it would be its own pull request and is not needed.

**Consequence.** Nothing runs on MemoryAgentBench in this thesis.
