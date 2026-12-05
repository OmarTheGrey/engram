---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TWIN-PLAN
chapter: related-work
pillar: twin
hypothesis: none
evidence:
  - docs/research/twin/05-papers.md
  - docs/readings/litreview/2509.19088-funhouse-mirrors.md
  - docs/readings/litreview/2610.34640-inferpriv.md
  - docs/readings/litreview/2608.17148-authorization-before-context.md
supersedes: none
---

**What.** A reading of thirty-nine papers of 2024 to 2026 on twins of individual people found that the usual design, a model given everything about a person and asked to speak as them, is neither faithful nor safe.

**Why.** The Twin plan needed to know how a twin should answer and what to measure.

**Result.** From the notes: a twin given a person's full answers scored 0.748 against 0.734 with no persona, and correlated with its person at r = 0.197 (2509.19088). Under privacy prompts, 13.0 to 33.4 percent of inferential leaks remained (2610.34640). An audience rule applied before context admitted 0 of 79 forbidden facts (2608.17148).

**Consequence.** ADR 0063, decisions 6 to 8: a twin is read as the asker, answers with cited evidence in a disclosed third person, relays what was recorded and declines to predict. Card TW37 proposes three measurements; none runs unregistered.
