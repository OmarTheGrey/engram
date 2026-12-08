---
date: 2026-12-08
author: claude-orchestrator
type: change
card: none
chapter: related-work
pillar: research
hypothesis: none
evidence:
  - papers/sok/build.py
  - papers/sok/corpus/selection.tsv
  - papers/sok/corpus/not-selected.tsv
  - papers/sok/tables/cross.json
  - papers/sok/tables/told.json
  - papers/sok/corpus/screening.json
supersedes: none
---

**What.** The SoK paper was revised after its internal review: sources exchanged, tables rebuilt from audits, findings restated.

**Why.** The first draft's headline results overstated its own records (the failure entry of the same date).

**Result.** Before: groups of the controls table assigned by hand; a tabulated number accepted if it occurred anywhere in a record; one model per study in the told-and-enforced table. After: `papers/sok/build.py` computes each group from coded fields, refuses a pair that does not occur together in a record, and builds the told-and-enforced table from every model-level result. Eighteen sources came in and sixteen went out (`papers/sok/corpus/screening.json`), keeping the lead's limit; each in-scope paper left out has a reason (`papers/sok/corpus/not-selected.tsv`), and none of them contradicts a finding. A table of evaluations by other authors was added (`papers/sok/tables/cross.json`).

**Consequence.** The findings are now conditional and narrower, and the paper says who evaluated each control.
