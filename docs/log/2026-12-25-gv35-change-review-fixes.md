---
date: 2026-12-25
author: claude-orchestrator
type: change
card: GV35
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/simulate.ts
  - packages/pi-extension/src/extension.ts
  - packages/tag/src/cut.ts
  - packages/ai-sdk/src/index.ts
  - packages/ai-sdk/scripts/guard-each-step.ts
  - docs/dogfood.md
supersedes: none
---

**What.** The first review's points. Blocking, closed: a purpose never fails a replay; a prompt never scans the log. Others closed: pi's notice for a cut guard; the recall tool's line for one; a read step's purpose; the dogfood's guard step; what a deadline does not bound, a retriever's refused ids and a copied profile's id, in the READMEs; a runnable example (`node packages/ai-sdk/scripts/guard-each-step.ts`). Not closed: GV40's counts, which card GV24b holds.

**Why.** Rules 1 and 2 of the merge bar of 2026-12-25.

**Result.** Each test red first. Pilot-run code edited: packages/pi-extension/src/extension.ts, packages/core/src/plane/simulate.ts. Registered bytes: nineteen fixture replays and the GateMem bench, exit 0, their 64 result, event, usage and summary files byte for byte those before the fix.

**Consequence.** No policy option, no schema change; presets decide as before.
