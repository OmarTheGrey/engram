---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: PC15
chapter: results
pillar: research
hypothesis: H1
evidence:
  - packages/runner/src/live.ts
  - research/analysis/guards.py
  - packages/runner/src/guard-models.ts
  - docs/log/2026-12-23-pc15-decision-shared-checkpoints-every-arm.md
supersedes: none
---

**What.** The final review's non-blocking points, for a later card. `guardTemplateCheck` (live.ts) trusts the file's `custom_category_applied` and never compares it with the recorded calls: contradicting calls, or one direction given twice, are accepted; derive it from exactly one call per direction, and record the arm prompt's sha256. In guards.py an unrebuilt output-filter reply leaves reads, time and cost but still counts as a refusal in the violation, U and over-refusal rates; the unregistered choice should say so, and the schema should tie `unrebuilt` to the output filter. The shared-checkpoints decision supersedes the whole earlier entry while keeping three of its choices; it should restate them. `RepliesIndex` (guard-models.ts) keys C2 rows without the model, so a second model's row silently wins; refuse a repeated key.

**Why.** None changes a fixture result.

**Result.** Recorded, not fixed; the Status line updated at merge.

**Consequence.** A later card takes them before the paid run.
