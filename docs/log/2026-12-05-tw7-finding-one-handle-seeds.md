---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW7
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/slots.test.ts
supersedes: none
---

**What.** The reviewer ran card TW7's property on one handle with the seeds 1, 7, 424242 and 99991, 600 runs each, before the fix pass.

**Why.** To learn whether one handle alone hides the race the two-handle probe found.

**Result.** All four passed: on one handle the write queue orders every keyed write, so the slot rule held; the failures needed a second handle (`docs/log/2026-12-05-tw7-finding-two-handle-race.md`). After the fix pass the property also draws import writes and has a two-handle case, and passes 600 runs at its own seed.

**Consequence.** The two-handle case stays in the property.
