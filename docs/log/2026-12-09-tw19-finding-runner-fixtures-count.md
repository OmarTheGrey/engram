---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW19
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - Makefile
  - docs/log/2026-12-09-tw19-change-voice-profile.md
supersedes: none
---

**What.** The review asked that the change entry state the replay count, and gave it as 15 configs. On this branch's base (e329d096) the Makefile's `RUNNER_FIXTURES` lists 14 configs (lines 178 to 195); the byte check ran those 14 replays and `make bench BENCH=gatemem`, 15 runs in all, which is likely where 15 came from.

**Why.** The earlier entry said "every replay" without a number, which a reader could not check.

**Result.** The change entry now names the 14 configs and the bench run apart.

**Consequence.** A later card that adds a config to `RUNNER_FIXTURES` changes this count.
