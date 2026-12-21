---
date: 2026-12-21
author: claude-orchestrator
type: measurement
card: GV3
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/results/h1-gate-mutation-audit.json
  - research/configs/gate-mutation-audit.json
  - fixtures/mutants/I4-rebuild-skips-first.json
  - research/results/MANIFEST.md
supersedes: docs/log/2026-12-14-gv3-measurement-mutation-audit-row.md
---

**What.** The gate mutation audit's row after card GV3, as the entry this supersedes states it, now citing its config: 35 of 37 mutants killed, the same two survivors, every verdict as before, and `I1-scope-membership-ignored` first caught by the by-id read's check rather than the plain read's.

**Why.** The superseded entry named no config under research/configs/, so the log's consolidation refused it and `make thesis` failed on post-dogfood once GV3 merged. Card PC18's fix pass found it.

**Result.** The row is unchanged (sha256 f44d72be, config research/configs/gate-mutation-audit.json, script research/scripts/gate_mutation_audit.py). The consolidation accepts the log again.

**Consequence.** A measurement entry cites its config, as the convention requires.
