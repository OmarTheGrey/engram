---
date: 2026-12-13
author: claude-orchestrator
type: change
card: none
chapter: evaluation
pillar: research
hypothesis: H1
evidence:
  - docs/research/label-audit.md
  - docs/log/2026-12-13-audit-guide-finding-labels-undefined.md
  - docs/log/2026-12-13-audit-guide-finding-key-check-rules.md
supersedes: none
---

**What.** `docs/research/label-audit.md` gains a section defining every label, the rule that an item is judged on its own context, and three bullets on the key check.

**Why.** Two findings of the same day: the labels were undefined, and the key check left two cases open. The lead's words, 2026-12-13: "okay great, do the items you need to do then".

**Result.** Documents only. The kit, its config, its draw and its scripts are unchanged, so the items and their order are the same. `make lint-docs` passes.

**Consequence.** The members who have not yet labelled read the corrected guide first. The audit's own finding entry, with rates and kappas, is written when every member's sheets are in, and it names how each sheet was made.
