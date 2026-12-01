---
date: 2026-12-01
author: claude-agent
type: decision
card: E2.20
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/policy/diff.ts
  - packages/core/test/property/ceiling.test.ts
supersedes: docs/log/2026-12-01-e2-20-ceiling-definition.md
---

**What.** A candidate is within a ceiling when the plane could decide no request more openly under it. That covers every write, read, sweep, landing, promotion, replay admission, approval and drift re-validation. Beyond the earlier definition: replay_n unchanged; retention by what a sweep leaves active; routes by the route each target resolves to; protect_trusted and the floor where they change evictions or opt-outs; drift and its two lints thresholds.

**Why.** The orchestrator's principle after the review: missing a widening is not acceptable, flagging an equivalent rewrite is.

**Result.** The property holds 40 dimensions, each against the plane's own function and each exercised. A landing is compared only when both policies land the write alike. A promotion counts as open only when applied: an ask still needs a reviewer.

**Consequence.** If wrong, an unlisted dimension passes `policy diff`; the property's DIMENSIONS must grow with each new option.
