---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW9
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/interview.ts
  - packages/core/src/twin/facets.ts
  - packages/view/src/interview.ts
supersedes: none
---

**What.** Review findings 6 and 7: a thirteenth question, `title` (employment, "What is your job title, and who employs you?"); `newcomer_mistakes` and `first_checks` added to card TW6's suggested keys; cautions in two hints; and a share line at the end.

**Why.** The employment facet had no question; two keys were outside the suggested vocabulary; the questions on colleagues and writing invite other people's data.

**Result.** Every question files under a suggested key (tested). The interview ends with `engram grants <the item just written> --add person:<colleague>,class=semantic,mode=read,expires=<90 days>`: the colleague is the one value only the person can name, so it stays a placeholder, said in words.

**Consequence.** Every count moved from twelve to thirteen.
