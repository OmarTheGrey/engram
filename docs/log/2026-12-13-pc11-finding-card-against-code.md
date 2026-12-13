---
date: 2026-12-13
author: claude-agent
type: finding
card: PC11
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - docs/tasks/PC11.md
  - research/scripts/pilot_roster.py
  - packages/runner/src/config.ts
supersedes: none
---

**What.** Where the card bent to the code or the listings.

**Why.** Recorded for review.

**Result.** A config name must match `^[a-z0-9][a-z0-9-]*$`, so H4's slots drop the dots (`lfm-2-5-24b`, `qwen3-5-9b`, `nemotron-3-5-lightning`, `nemotron-3-5-super-vl`). No slot reads card PC10's listing any more, so it leaves the roster's listing block, kept in `openrouter-endpoints.json`. Terra is in the base listing and the new one, so the roster names it under `rereads`. The free and Muse Spark rules move to `rule.retired`. The card's sizes, seeds, H4 members and B1 changed four times by the lead's later words; the consolidated design is built. The pilots' runs are on the roster, not the registered M1. `docs/research/evaluation-plan.md`, which the reserve is for, does not exist yet on post-dogfood; the Govern plan names it for a later card.

**Consequence.** None beyond the entries that record each.
