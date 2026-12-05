---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW7
chapter: related-work
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/slots.ts
  - docs/readings/litreview/repo-memobase.md
  - docs/readings/litreview/repo-distilly.md
  - docs/readings/litreview/2504.19413-mem0.md
  - docs/readings/litreview/repo-honcho-dreamer-and-deletion.md
supersedes: none
---

**What.** How four projects decide an update against an existing memory, reread for card TW7 (licences no object, ADR 0064).

**Why.** The brief asked to take what improves a proposal's reasoning inputs.

**Result.** Memobase (358c16bb, Apache-2.0): a model emits `- APPEND::APPEND`, `- UPDATE::<memo>` or `- ABORT::ABORT` against the current memo and rewrites it in place; ported as format and parse. Distilly (0afc45c2, MIT): append only, a confirmation ignored, a contradiction put to the user with existing value, new value and source; ported as the rule. Mem0 (2504.19413): the update step sees the nearest memories with ids and old text, and v3 drops exact duplicates by hash; taken as the proposal's `replaces` with values and the unchanged check. Honcho (AGPL): deduction tells a newer conclusion by time; taken as an idea, no text.

**Consequence.** Each decides inside the store; here every step is a gate event.
