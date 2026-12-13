---
date: 2026-12-13
author: claude-orchestrator
type: change
card: GV45
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - docs/research/team-memory-audit.md
  - research/configs/team-memory-audit.json
  - docs/log/2026-12-13-gv45-finding-audit-levels-undefined.md
  - docs/log/2026-12-13-gv45-decision-lead-sheet-model-proposed.md
supersedes: none
---

**What.** After card GV45 merged: a guide for the benchmark's audit, and the audit config declaring the lead's sheet `model-proposed`.

**Why.** A finding and a decision of the same day: a blind reader had no definition of the levels, and the lead's sheet is proposed by a model reader and decided by the lead.

**Result.** `docs/research/team-memory-audit.md` is new; `research/configs/team-memory-audit.json` changes one reader's kind and names the model; the datasheet's audit section and the documents index point to the guide; card GV45's status says merged. The generator, the set and its MANIFEST row are untouched, so the row's sha256 is the same. The audit's tests, `make lint` and `make lint-docs` pass.

**Consequence.** The kit is drawn after this merges, so that `readers.json` records the kinds as declared.
