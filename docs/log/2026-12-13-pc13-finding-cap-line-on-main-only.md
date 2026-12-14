---
date: 2026-12-13
author: claude-orchestrator
type: finding
card: PC13
chapter: design
pillar: research
hypothesis: none
evidence:
  - AGENTS.md
  - CLAUDE.md
supersedes: none
---

**What.** The review asked for AGENTS.md's programme cap of 226.54 to be corrected; on `post-dogfood` AGENTS.md already gives card PC11's 70.21.

**Why.** 226.54 is card PC10's cap, still in the frozen main branch's copy (`499be982`), which this card does not touch.

**Result.** The line on `post-dogfood` now also names card PC13's recount, its caps in the registered run order ending at 139.40, and card PC19, which writes them before the paid window; CLAUDE.md is byte-identical.

**Consequence.** Main gets the line when `post-dogfood` merges at gate C.
