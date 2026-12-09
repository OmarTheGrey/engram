---
date: 2026-12-08
author: claude-agent
type: decision
card: TW42
chapter: design
pillar: distill
hypothesis: none
evidence:
  - docs/decisions/0046-replay-validation-source.md
  - packages/core/src/distill/person-content.ts
supersedes: none
---

**What.** The overlap is word trigram containment in the strict content form: the share of a person item's distinct trigrams the candidate also holds; one item at or above the threshold refuses. Items under three words are not compared.

**Why.** Containment asks whether the person's item is inside the procedure, which is the leak, while Jaccard would shrink with a long procedure. The strict form keeps case and punctuation, as the card asks; trigrams stop single common words from counting. Short items are skipped so that a name or a two-word preference does not refuse every procedure mentioning it.

**Result.** ADR 0046's amendment of 2026-12-08 records the measure, the threshold's meaning and that a hold never rewrites the candidate.

**Consequence.** A paraphrase or a two-word fact passes the check; the reason states the threshold so a reader can judge it.
