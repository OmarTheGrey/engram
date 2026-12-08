---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: none
chapter: related-work
pillar: research
hypothesis: none
evidence:
  - papers/sok/corpus/screening.json
  - papers/sok/corpus/topup/attacks-log.md
  - papers/sok/corpus/topup/defences-log.md
  - papers/sok/generated/counts.tex
supersedes: none
---

**What.** A targeted search run on 8 December 2026 for the SoK paper found more in-scope papers on governing agent memory than the reading corpus in `docs/readings/litreview` held.

**Why.** The reading corpus was gathered for the project, not for a survey, so the paper treated it as a seed and tested its coverage on six topics.

**Result.** The reading corpus gave 128 coded candidates; the search, and two context papers added in revision, added 156 it lacked (`\nCandidatesSweep` and `\nCandidatesTopup` in `papers/sok/generated/counts.tex`; the counts of searches and opened records are in `papers/sok/corpus/screening.json`). The gaps were widest for attacks through an agent's own writes, deletion and its residue, and comparisons of an instructed policy with an enforced one.

**Consequence.** The reading corpus is not a complete map of the field after September 2026. Positioning text and ADRs that argue from "no prior work does X" should check `papers/sok/corpus/corpus.json` first.
