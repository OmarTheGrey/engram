---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: PC15
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/judge-check.ts
  - packages/runner/scripts/run.ts
  - packages/runner/src/interim.ts
  - research/analysis/freeze.py
  - research/tests/test_interim_tier.py
  - Makefile
supersedes: none
---

**What.** post-dogfood moved three times during the fix pass (GV40, #343 and #344; GV47, #345; PC14, #346). The GV47 and PC14 rebases conflicted in the Makefile, AGENTS.md, `run.ts`'s durable refusal chain, the freeze lists, the interim manifest's hypothesis list (PC14's E1 to E9 kept) and the interim tier's gate D total (both cards' requests summed); each kept both cards' entries, the earlier card's first. `make lint` then failed: GV47's `censusOf` copied a row's condition into a field typed as a registered condition, which PC15 had widened to include `C2+<arm>`.

**Why.** Cards built at once on the same lists and the same row type.

**Result.** The field takes the row's condition cast, with a comment: its filter admits only the conditions it names. Every gate rerun on the final base.

**Consequence.** None for the card.
