---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TWIN-PLAN
chapter: related-work
pillar: twin
hypothesis: none
evidence:
  - docs/research/twin/03-open-source.md
supersedes: none
---

**What.** A study of the open-source digital twin, user profile and work capture projects found none that can sit under the plane whole.

**Why.** The lead asked whether to integrate such repositories or build our own from the best of them.

**Result.** Licences and last pushes were read with `gh api` on 2026-12-05. Honcho, Khoj and WeClone are AGPL-3.0; screenpipe has moved to a commercial licence; Second Me (Apache-2.0) builds its twin by fine-tuning and was last pushed on 2025-09-30; Memobase (Apache-2.0) decides merges inside itself. Four projects have small parts worth porting: Employee001 (MIT) for facet names and an interview loop, Memobase for profile topics and a proposal format, Distilly (MIT) for its merge rule, OpenExecutive (Apache-2.0) for a voice profile checked by code and disclosure rules.

**Consequence.** ADR 0063, decision 2: build on the plane and port those four parts, each by its own card under ADR 0037.
