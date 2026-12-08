---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW14
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/tools.test.ts
  - docs/tasks/backlog.md
  - docs/log/2026-12-07-tw11-failure-canary-digits-in-hash.md
supersedes: none
---

**What.** The reviewer's whole run of the projects failed once in `packages/cli/test/tools.test.ts` (line 925, "no answer of the suite carried a key, a private key or memory content"): a random audit sha256 (`c0441715...`) contained the canary digits "4417".

**Why.** A four-digit canary turns up in a hex hash about once in a few hundred runs. The test is not card TW14's and its file is not in this card's diff.

**Result.** It passed alone twice (37 of 37). It is already the backlog row "A canary that a random hash can contain", opened in round 1 from cards TW8's and TW11's entries.

**Consequence.** None for this card; the backlog row stands.
