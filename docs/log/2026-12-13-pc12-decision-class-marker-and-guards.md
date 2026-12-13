---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: PC12
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/interim.ts
  - packages/runner/src/live.ts
  - packages/runner/src/config.ts
supersedes: none
---

**What.** A config is interim when its name starts with `interim-`; it must carry `spend_cap_usd: 0` and call only `:free` ids, and no model may judge its own replies. A config not so named refuses the zero cap, and an experiment config refuses any `:free` model. The zero cap comes only from a config, never from `ENGRAM_SPEND_CAP_USD`. `make interim` takes no MODEL.

**Why.** Two guards stand between an interim run and a paid call: the class rule at start and the per-call check before each call is sent. The generator writes both the name and the cap, checked byte for byte. A model taken from the config cannot be mistyped.

**Result.** Tests try a priced model, the registered judge, a missing cap, an edited copy, a pilot config and a MODEL flag; each is refused.

**Consequence.** Card PC11's free rule now holds at run time, not only in tests.
