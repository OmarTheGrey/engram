---
date: 2026-12-01
author: claude-agent
type: failure
card: E9.13
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/policy/cases.test.ts
  - packages/server/test/contract.test.ts
supersedes: none
---

**What.** After the second merge of main, three tests failed: two of card E2.20's in core and one of card E2.14's in the server's contract suite, each using erasure.mode as the option nothing builds.

**Why.** This card built that option, the last one; the fix pass had not run the server's project, and E2.20 arrived with the merge.

**Result.** Each test now holds the built option to its behaviour: a shred candidate is simulated and diffed, and decides as without it; the refusal stays tested with a table of its own. Core 4146 passed (the rebuild timeout passed alone), server 187 passed.

**Consequence.** A card that builds an option runs every project that names it.
