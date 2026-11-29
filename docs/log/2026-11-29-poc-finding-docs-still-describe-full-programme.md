---
date: 2026-11-29
author: claude-orchestrator
type: finding
card: none
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - docs/research/preregistration.md
  - docs/roadmap.md
  - docs/decisions/0054-systems-thesis-with-pilot-proofs-of-concept.md
supersedes: none
---

**What.** After ADR 0054, the pre-registration and the roadmap still describe the full programme: H1 live from 1 to 8 December as four shards, Gate C on 13 December, and five confirmatory tests.

**Why.** The decision was recorded first, on its own, so that the rewrite of the pre-registration can go to the lead as one text to approve (card PC1).

**Result.** Until PC1 merges, ADR 0054 is the authority where those documents disagree with it, and says so in its Consequences. The roadmap's "What is left" table also still lists as not started the 25 cards of the second absorb plan that merged on 2026-11-28 (pull requests 131 to 179).

**Consequence.** PC1 rewrites both documents and the roadmap's table from `git log`. No live call is made before it merges.
