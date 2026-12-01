---
date: 2026-12-01
author: claude-agent
type: finding
card: ADRC
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - docs/decisions/0036-cassettes-beyond-the-repository.md
  - docs/decisions/0054-systems-thesis-with-pilot-proofs-of-concept.md
  - docs/tasks/PC5.md
supersedes: none
---

**What.** The Zenodo fetch script and deposit procedure ADR 0036 requires do not exist, and no card owns them.

**Why.** ADR 0054 decision 10 and cards PC5 to PC9 deposit pilot cassettes "as ADR 0036 has it"; `research/scripts/` has no fetch script and `docs/conventions/` no deposit procedure.

**Result.** A pilot row could not be reproduced from a clone by replay until they exist.

**Consequence.** A new card before card PC5's pull request (backlog, card ADRC section).
