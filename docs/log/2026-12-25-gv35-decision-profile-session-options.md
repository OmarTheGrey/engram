---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV35
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/pi-package/profiles/session.json
  - packages/pi-package/src/config.ts
  - packages/pi-package/test/unit/config.test.ts
supersedes: none
---

**What.** The Govern profile's guard lives in `packages/pi-package/profiles/session.json`, keyed by the profile's policy id (`profile.knowledge`), not in `knowledge.yaml`. `ENGRAM_GUARD` (off, on, or a deadline in ms) and `ENGRAM_GUARD_K` override it under any policy; a value it cannot read fails the load.

**Why.** "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me" (the lead, 2026-12-03). A policy cannot hold a session option without a policy field (the card allows no policy option), and knowledge.yaml is read as a policy by the policy-cases row (research/configs/policy-cases.json) and the Knowledge dogfood, which should not meet a session setting. Which options a profile turns on is wiring; the plane decides every guard alike.

**Result.** The profile's policy bytes unchanged; the unit tests cover each setting.

**Consequence.** A later profile adds its row to session.json.
