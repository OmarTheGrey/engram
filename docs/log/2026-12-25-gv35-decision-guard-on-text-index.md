---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV35
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/pi-extension/src/extension.ts
  - packages/pi-package/src/config.ts
  - packages/pi-package/profiles/session.json
  - packages/ai-sdk/README.md
  - docs/dogfood-runbook.md
supersedes: none
---

**What.** The extension's `guard` option takes `retrieval: "index"` (card GV5), absent by default; the pi package sets it on every guard it turns on. The guard step records it, so the session replays. The Knowledge dogfood serves with `--retrieval index`, and the kit's and the middleware's READMEs say to.

**Why.** "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me" (the lead, 2026-12-03). An empty guard on real questions defeats the card's goal, and on the index the deadline lowers how many matches the fetch offers (not its seeks: card GV56). Only `Plane.guard` uses the index, so `memory_read` and every other call are unchanged. The kit cannot choose: its server is built with its own retrieval.

**Result.** Tests in core, the extension and the package.

**Consequence.** Words match whole, without stemming: "deploy" does not find "deploys".
