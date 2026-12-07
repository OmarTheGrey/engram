---
date: 2026-12-07
author: claude-orchestrator
type: decision
card: PC10
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/price-check.ts
supersedes: none
---

**What.** The price check's listing fetcher sends the User-Agent `generic-client/1.0`.

**Why.** The review found the first version sent a string naming the project; a request to an outside service carries no identifying detail it does not need.

**Result.** `USER_AGENT` in `packages/runner/src/price-check.ts`; the listing is public and read with no key, as before.

**Consequence.** None.
