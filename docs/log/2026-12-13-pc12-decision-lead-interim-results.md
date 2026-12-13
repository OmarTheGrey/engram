---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: PC12
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/research/preregistration.md
  - research/configs/interim/free-endpoints.json
  - research/configs/interim/manifest.json
supersedes: none
---

**What.** Interim results on four free endpoints are registered before the paid runs, at their own tier, deciding nothing.

**Why.** The lead, 2026-12-13: "the smoke run results on free endpoints should be registered as interim results before we do the experiments, and use free endpoints from deepseek and nvidia models as they have generous rate limits", then "let's use 3.5 lightning and 3.5 super vl as well as the two gemma 4 free endpoints available for the smokes". The roles (Gemma 4 31B the agent, Super VL the judge), the sizes and the safeguards are the orchestrating session's.

**Result.** The pre-registration's section, the manifest and the free endpoints' record. No free DeepSeek model is listed, so none is used.

**Consequence.** `prereg-interim` is tagged before the first interim call, once card PC13 has registered the arms.
