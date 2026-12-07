---
date: 2026-12-07
author: claude-orchestrator
type: decision
card: PC10
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/openrouter-endpoints.json
  - docs/research/preregistration.md
  - research/configs/openrouter-endpoints/2026-12-07/z-ai_glm-5.3.json
supersedes: none
---

**What.** The pinning rule's amendment excludes Wafer for M1's primary pin only; the fallback, GLM-5.3, is pinned by the plain amended rule, Wafer allowed. The lead approved the coordinator's recommendation on 2026-12-07 with "Sounds good".

**Why.** Wafer's ninefold change of V4 Pro's input price caused this card, so M1's primary pin avoids Wafer. The fallback is pinned again from a fresh listing on the day of a switch, so a Wafer price change before then is seen; and GLM-5.3's next qualifying endpoint not Wafer's costs about three times as much.

**Result.** GLM-5.3 at `wafer/us` (fp4; 0.0697, 1.40, cache read 0.0689 per million) costs about 54.72 dollars at the registered price weights; AkashML's `akashml/fp4` (0.19, 4.40) about 150.53 (`research/configs/openrouter-endpoints.json`, the notes).

**Consequence.** The pin of `openrouter/z-ai/glm-5.3` names no excluded provider.
