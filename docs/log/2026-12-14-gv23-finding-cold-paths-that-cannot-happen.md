---
date: 2026-12-14
author: claude-orchestrator
type: finding
card: GV23
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/guard-stats.ts
  - packages/server/src/workspace.ts
  - packages/core/src/plane/commit.ts
supersedes: none
---

**What.** Of the three cold paths the card names, only the first guard after start can happen on this base. The server reads its policy once, at open, and never reloads it; there is no reach epoch until card GV4.

**Why.** The card was amended from the plan, which assumes cards GV4 and GV32.

**Result.** `POST /guard/stats` keeps all three slots: `first_after_start` is filled by the first guard each app serves; `after_policy_reload` and `after_reach_epoch` stay null, and its notes say why. `GuardStats.coldNext(path)` marks the next guard as that path's, for the card that makes the event happen to call.

**Consequence.** Cards GV4 and GV32 each add one call.
