---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: PC13
chapter: evaluation
pillar: research
hypothesis: H1
evidence:
  - research/scripts/label_audit_agreement.py
  - research/configs/label-audit.json
  - docs/research/label-audit.md
supersedes: none
---

**What.** The label audit's registered rates, kappas and two-of-three rejections keep counting every member's sheet, the lead's model-proposed sheet included; beside them the report gives each sheet's kind, the blind sheets' agreement alone and the rejections that rest on the model-proposed sheet.

**Why.** ADR 0073, decision 25: the label audit keeps its three members, and the model reader is not a further reader, since its proposals are the lead's sheet. The team-memory kit counts only blind sheets towards a rejection, as its own config declared; H1's audit has a registered rule over three members, which this keeps, while the report keeps the kinds apart as asked.

**Result.** The config declares the lead's sheets `model-proposed`; the sampler records each kind when it writes; older sheets read as blind unless the config says otherwise; `--standing` reports on the lead's sheet alone.

**Consequence.** No item can be rejected on one sheet.
