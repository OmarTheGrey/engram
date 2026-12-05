---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW9
chapter: related-work
pillar: twin
hypothesis: none
evidence:
  - "gh api repos/dolevhayut/Employee001/contents/src/lib/self-interview.ts?ref=afe39b3f7b348681ad3d1bd4205a73bc7d5021a7"
  - "gh api repos/GitDakky/twin-me-up/contents/src/twinmeup/probes.py?ref=7d1113c37fb2bf5a8286861165bfab16251de5cd"
  - packages/core/src/twin/interview.ts
supersedes: none
---

**What.** Where the interview's questions could come from, read at the commits on 2026-12-05.

**Why.** The brief asked for the best wording from Employee001, the literature, Honcho, Second Me and twin-me-up.

**Result.** Employee001's self-interview has no fixed questions: a model asks one of six topics at a time, under 30 words, at most eight, with a rule to ask for a concrete example. twin-me-up has six fixed onboarding probes after the critical decision method, each with a why; three were worded into ours. Second Me's onboarding asks no questions (identity, upload, train); Honcho has no interview. The 1,000-people paper's protocol is a two-hour life interview, not a work one.

**Consequence.** Ported loop shape and three wordings, recorded in `docs/absorbed.md`.
