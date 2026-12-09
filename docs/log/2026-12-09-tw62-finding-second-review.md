---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW62
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/events.ts
  - packages/core/src/plane/read-reason.ts
  - packages/core/src/policy/consent.ts
  - packages/core/test/property/delegation.test.ts
  - research/results/MANIFEST.md
supersedes: none
---

**What.** The second review's facts. A: a minted key's twin ask about person:eve was missing from Eve's `/twin/disclosures` and from `askOf` and `twinAsksOf`, its counts unparsed. B: Ada's minted key admitted a procedure whose release ended in a forged clause (plan "nothing to see"); no key plan was named and her `/notices` was empty. C: three delegate seen marks of one agent declaration, through `/consent/seen` and `/notices/seen`, were all allowed. D: real older stale plans: 18 in one generator, 0 elsewhere. E: the ADR missed the `minted` field's deletion and the shared shell; `/viewer` gave `delegate: false` for a minted key, so `engram mcp --server` refused it wrongly; decisions 6, 11 and 13 overstated.

**Why.** Evidence beside the fixes.

**Result.** The review's `make test-repro` was cut at h2-frontier-axes (exit 143); the 23 rows after it rerun alone; all 40 rows reproduced.

**Consequence.** Each fixed test first in this pass.
