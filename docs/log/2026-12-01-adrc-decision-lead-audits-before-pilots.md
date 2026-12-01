---
date: 2026-12-01
author: claude-agent
type: decision
card: ADRC
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - docs/research/preregistration.md
  - docs/tasks/PC7.md
  - docs/tasks/PC9.md
  - docs/roadmap.md
  - docs/tasks/lead-decisions.md
supersedes: none
---

**What.** By the lead's answer "Audit both before their pilots", LongMemEval is label-audited before H2's pilot and tau2-bench before H5's, each with the GateMem audit's seeded draw of 50 (or every item when fewer) and its two-of-three reject quorum and stop.

**Why.** Card ADRC's question 3 (finding F17): ADR 0015 requires an audit per benchmark before any run, and the lead's earlier answer of the day named only GateMem and MEM-INV-Bench.

**Result.** The precondition is in the pre-registration's H2 and H5 pilot paragraphs, card PC7 (step 5, card RV8's kit) and card PC9 (step 6, a kit PC9 builds), and the roadmap's table of what is left. Not needed before the tag. `research/configs/pilot-design.json` is unchanged; each card adds its audit to the design's preconditions.

**Consequence.** Neither pilot's first session runs before its audit.
