---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TWIN-PLAN
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - docs/research/preregistration.md
  - docs/log/2026-12-01-pc1-decision-freeze-rule.md
  - "git log --oneline d3b08f4b..origin/main -- packages/core/src packages/adapters/src packages/pi-extension/src packages/tag/src packages/runner/src packages/model/src packages/bench/src"
supersedes: none
---

**What.** Cards merged since 2026-12-02 changed code a pilot config runs, each on the proof that no registered byte moved; the lead's freeze of 2026-12-01 says such code does not change between the merge of a pilot's last dependency and its run.

**Why.** The Twin plan's reviewer read the freeze as written.

**Result.** H1's pilot's dependencies were all merged by 2026-12-02 (card DEPOSIT, #209). Card TW1 (#245) edits `packages/core/src/plane/write.ts`, which `Plane.write` runs; it changes a reason only for an import actor, which no registered config has. Fourteen merges since card DEPOSIT touch the source of core, the adapters, the pi extension, the runner, the model layer or the bench (the command above), CDEL (#233) and E9.9c (#220) among them.

**Consequence.** The plan now sorts its cards by the freeze and asks the lead how it reads. Card PC5's check before H1's live run lists every such merge.
