---
date: 2026-12-01
author: claude-agent
type: decision
card: PC1
chapter: design
pillar: research
hypothesis: H4
evidence:
  - research/configs/pilot-roster.json
  - docs/tasks/lead-decisions.md
supersedes: none
---

**What.** The text registers that every pilot endpoint honours `seed` and that the unseeded exception of the lead's answer 4 of 2026-12-01 does not apply.

**Why.** Answer 4 admits an unseeded free endpoint, labelled and never pooled, only if card PC2 finds fewer than two free endpoints that honour `seed`; the roster's summary records the count.

**Result.** `summary.free_models_passing_seeded` is 6 from 2 makers (`summary.free_makers_passing_seeded`), and `summary.unseeded_admitted` is false; the seed-first rule of 2026-11-26 holds for every pilot.

**Consequence.** A later roster that falls below two seeded free endpoints would need the exception written in by amendment.
